// Automation Store checkout: creates the order record and a Stripe Checkout session.
// One-time setup fees are charged in GBP. An optional managed plan is added as a
// monthly subscription with the setup fees attached to the first invoice.
import { appOrigin } from "../_shared/app-origin.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { configurationExtras, DEFAULT_CONFIG_SCHEMA } from "../_shared/storePricing.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

interface Item {
  kind?: "product" | "bundle";
  slug: string;
  name: string;
  unitPricePence: number;
  quantity?: number;
  configuration?: Record<string, unknown>;
}

interface Body {
  items: Item[];
  plan?: { slug: string; name: string; pricePence: number } | null;
  customer: {
    full_name?: string;
    email: string;
    phone?: string;
    business_name?: string;
    website?: string;
    industry?: string;
    notes?: string;
  };
  workspaceId?: string | null;
  /** Currency the customer chose. Non-Stripe currencies fall back to GBP. */
  currency?: string;
}

const STRIPE_CURRENCIES: Record<string, string> = { GBP: "gbp", USD: "usd", EUR: "eur" };

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
  );

  try {
    const body = (await req.json()) as Body;
    const requested = (body.items ?? []).filter((i) => i && typeof i.slug === "string").slice(0, 30);
    if (!requested.length) throw new Error("Your cart is empty.");

    // Prices always come from the published catalogue. Any amount the browser
    // sends is ignored, so a customer can never set their own price.
    const productSlugs = requested.filter((i) => i.kind !== "bundle").map((i) => i.slug);
    const bundleSlugs = requested.filter((i) => i.kind === "bundle").map((i) => i.slug);
    const [{ data: products }, { data: bundles }] = await Promise.all([
      productSlugs.length
        ? supabase.from("store_products").select("slug, name, base_price_pence, config_schema")
            .in("slug", productSlugs).eq("is_published", true)
        : Promise.resolve({ data: [] as any[] }),
      bundleSlugs.length
        ? supabase.from("store_bundles").select("slug, name, price_pence")
            .in("slug", bundleSlugs).eq("is_published", true)
        : Promise.resolve({ data: [] as any[] }),
    ]);
    const productBySlug = new Map((products ?? []).map((r: any) => [r.slug, r]));
    const bundleBySlug = new Map((bundles ?? []).map((r: any) => [r.slug, r]));

    const items: Item[] = requested.map((i) => {
      if (i.kind === "bundle") {
        const bundle = bundleBySlug.get(i.slug);
        if (!bundle) throw new Error("An item in your cart is no longer available. Please refresh your cart.");
        return { ...i, name: bundle.name, unitPricePence: Number(bundle.price_pence) };
      }
      const product = productBySlug.get(i.slug);
      if (!product) throw new Error("An item in your cart is no longer available. Please refresh your cart.");
      const schema = Array.isArray(product.config_schema) && product.config_schema.length
        ? product.config_schema
        : DEFAULT_CONFIG_SCHEMA;
      return {
        ...i,
        name: product.name,
        unitPricePence: Number(product.base_price_pence) + configurationExtras(schema, i.configuration ?? {}),
      };
    });
    if (items.some((i) => !Number.isFinite(i.unitPricePence) || i.unitPricePence <= 0)) {
      throw new Error("An item in your cart could not be priced. Please contact us.");
    }

    let plan: { slug: string; name: string; pricePence: number } | null = null;
    if (body.plan?.slug) {
      const { data: planRow } = await supabase.from("store_plans").select("slug, name, price_pence")
        .eq("slug", body.plan.slug).eq("is_published", true).maybeSingle();
      if (!planRow) throw new Error("That support plan is no longer available.");
      plan = { slug: planRow.slug, name: planRow.name, pricePence: Number(planRow.price_pence) };
    }
    const email = (body.customer?.email ?? "").trim().toLowerCase();
    if (!email || !email.includes("@")) throw new Error("A valid email address is required.");

    // Optional signed-in user
    let userId: string | null = null;
    const token = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
    if (token) {
      const { data } = await supabase.auth.getUser(token);
      userId = data.user?.id ?? null;
    }

    // An order is only attached to a workspace when the signed-in buyer
    // belongs to it; a visitor cannot file an order under someone else's.
    let orderWorkspaceId: string | null = null;
    if (userId && typeof body.workspaceId === "string" && /^[0-9a-f-]{36}$/i.test(body.workspaceId)) {
      const { data: member } = await supabase.rpc("is_workspace_member", { _user_id: userId, _workspace_id: body.workspaceId });
      if (member === true) orderWorkspaceId = body.workspaceId;
    }

    const monthlyBase = plan?.pricePence ?? 0;

    // Resolve the charging currency. Catalogue prices are stored in GBP pence;
    // convert server-side from the live rates table (never trust client amounts).
    const requestedCurrency = (body.currency ?? "GBP").toUpperCase();
    const currency = STRIPE_CURRENCIES[requestedCurrency] ? requestedCurrency : "GBP";
    let fx = 1;
    if (currency !== "GBP") {
      const { data: rateRows } = await supabase
        .from("currency_rates")
        .select("quote, rate")
        .eq("base", "USD")
        .in("quote", ["GBP", currency]);
      const map = new Map((rateRows ?? []).map((r: any) => [r.quote, Number(r.rate)]));
      const gbpRate = map.get("GBP");
      const target = map.get(currency);
      if (gbpRate && target) fx = target / gbpRate;
      else console.warn("[store-checkout] missing FX rate, charging in GBP");
    }
    const stripeCurrency = fx === 1 && currency !== "GBP" ? "gbp" : STRIPE_CURRENCIES[currency];
    const orderCurrency = stripeCurrency === "gbp" ? "GBP" : currency;
    const toCharge = (pence: number) =>
      orderCurrency === "GBP" ? pence : Math.round((pence * fx) / 50) * 50;

    // All stored amounts are in the order's charging currency (minor units).
    const priced = items.map((i) => ({
      ...i,
      quantity: Math.max(1, Math.min(20, i.quantity ?? 1)),
      chargeUnit: toCharge(i.unitPricePence),
    }));
    const oneTimeTotal = priced.reduce((sum, i) => sum + i.chargeUnit * i.quantity, 0);
    const monthlyTotal = toCharge(monthlyBase);

    const { data: order, error: orderErr } = await supabase
      .from("store_orders")
      .insert({
        user_id: userId,
        workspace_id: orderWorkspaceId,
        email,
        full_name: body.customer.full_name ?? null,
        phone: body.customer.phone ?? null,
        business_name: body.customer.business_name ?? null,
        website: body.customer.website ?? null,
        industry: body.customer.industry ?? null,
        notes: body.customer.notes ?? null,
        status: "pending",
        currency: orderCurrency,
        subtotal_pence: oneTimeTotal,
        total_pence: oneTimeTotal,
        monthly_total_pence: monthlyTotal,
        plan_slug: plan?.slug ?? null,
      })
      .select("id")
      .maybeSingle();
    if (orderErr || !order) throw new Error(orderErr?.message || "Could not create the order.");

    const itemRows = priced.map((i) => ({
      order_id: order.id,
      kind: i.kind ?? "product",
      product_slug: i.kind === "bundle" ? null : i.slug,
      bundle_slug: i.kind === "bundle" ? i.slug : null,
      name: i.name,
      unit_price_pence: i.chargeUnit,
      quantity: i.quantity,
      configuration: i.configuration ?? {},
    }));
    const { error: itemsErr } = await supabase.from("store_order_items").insert(itemRows);
    if (itemsErr) throw new Error(itemsErr.message);

    const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY") || "", {
      apiVersion: "2025-08-27.basil",
    });

    const origin = appOrigin(req);
    const successUrl = `${origin}/automations/success?order=${order.id}`;
    const cancelUrl = `${origin}/automations/checkout?cancelled=1`;

    const setupLines = priced.map((i) => ({
      quantity: i.quantity,
      price_data: {
        currency: stripeCurrency,
        unit_amount: i.chargeUnit,
        product_data: { name: `${i.name} — automation setup` },
      },
    }));

    const metadata = {
      type: "store_order",
      orderId: order.id,
      userId: userId ?? "",
      workspaceId: orderWorkspaceId ?? "",
    };

    let session: Stripe.Checkout.Session;
    if (plan && monthlyTotal > 0) {
      // Subscription mode also accepts one-time line items; they are billed on
      // the first invoice alongside the monthly managed plan.
      session = await stripe.checkout.sessions.create({
        mode: "subscription",
        customer_email: email,
        line_items: [
          ...setupLines,
          {
            quantity: 1,
            price_data: {
              currency: stripeCurrency,
              unit_amount: monthlyTotal,
              recurring: { interval: "month" as const },
              product_data: { name: `${plan.name} — managed automation plan` },
            },
          },
        ],
        subscription_data: { metadata },
        success_url: successUrl,
        cancel_url: cancelUrl,
        metadata,
      });
    } else {
      session = await stripe.checkout.sessions.create({
        mode: "payment",
        customer_email: email,
        line_items: setupLines,
        success_url: successUrl,
        cancel_url: cancelUrl,
        metadata,
        payment_intent_data: { metadata },
      });
    }

    if (!session.url) throw new Error("Stripe did not return a checkout URL.");

    await supabase
      .from("store_orders")
      .update({ stripe_session_id: session.id })
      .eq("id", order.id);

    return new Response(JSON.stringify({ url: session.url, orderId: order.id }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error("[store-checkout]", msg);
    return new Response(JSON.stringify({ error: msg }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
