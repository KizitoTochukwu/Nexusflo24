import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCaller } from "../_shared/trusted-caller.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const body = await req.json().catch(() => ({}));
    const referralCode = typeof body.referralCode === "string" ? body.referralCode.trim().toLowerCase() : "";
    if (!/^[0-9a-f]{8}$/.test(referralCode)) return json({ error: "Invalid referral code" }, 400);

    const adminClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    // The referred account is always the signed-in caller. An account id sent
    // in the request is ignored, so nobody can credit a referral for someone else.
    const caller = await getCaller(req, adminClient);
    const referredUserId = caller?.id ?? null;

    // Referral codes are the first 8 characters of the referrer's account id.
    const { data: referrer } = await adminClient
      .from("profiles")
      .select("id")
      .gte("id", `${referralCode}-0000-0000-0000-000000000000`)
      .lte("id", `${referralCode}-ffff-ffff-ffff-ffffffffffff`)
      .limit(1)
      .maybeSingle();
    if (!referrer) return json({ error: "Invalid referral code" }, 404);

    if (referredUserId) {
      if (referredUserId === referrer.id) return json({ error: "You cannot refer yourself" }, 400);
      // One referral per referred account, whoever the referrer is.
      const { data: existing } = await adminClient
        .from("referrals").select("id").eq("referred_user_id", referredUserId).limit(1).maybeSingle();
      if (existing) return json({ success: true, message: "Already tracked" });

      await adminClient.from("referrals").insert({
        referrer_user_id: referrer.id,
        referred_user_id: referredUserId,
        referral_code: referralCode,
        status: "signed_up",
      });
      return json({ success: true });
    }

    // Signed-out visit: record at most one anonymous click per code every
    // 10 minutes. Clicks carry no account and earn nothing.
    const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const { data: recent } = await adminClient
      .from("referrals").select("id")
      .eq("referral_code", referralCode).is("referred_user_id", null).gte("created_at", since)
      .limit(1).maybeSingle();
    if (!recent) {
      await adminClient.from("referrals").insert({
        referrer_user_id: referrer.id,
        referred_user_id: null,
        referral_code: referralCode,
        status: "clicked",
      });
    }
    return json({ success: true });
  } catch (err: any) {
    console.error("track-referral error:", err);
    return json({ error: "Could not record the referral" }, 500);
  }
});
