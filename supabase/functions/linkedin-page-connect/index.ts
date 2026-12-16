import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3.23.8";
import { encryptMeta } from "../_shared/meta-crypto.ts";
import { LinkedInError, pageId, verifyLinkedInPage } from "../_shared/linkedinPublish.ts";

const Body = z.object({ workspace_id: z.string().uuid(), page_id: z.string().min(1).max(64), access_token: z.string().trim().min(1).max(20000), page_name: z.string().trim().max(120).optional(), expires_at: z.string().datetime().nullable().optional() });
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const auth = req.headers.get("authorization") ?? "";
  const token = /^bearer /i.test(auth) ? auth.slice(7) : "";
  if (!token) return json({ error: "Sign in required" }, 401);
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const caller = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
    const { data: claims } = await caller.auth.getClaims(token);
    const userId = claims?.claims?.sub;
    if (!userId) return json({ error: "Invalid session" }, 401);
    const parsed = Body.safeParse(await req.json().catch(() => ({})));
    // Never include validation input or any token-derived details in errors.
    if (!parsed.success) return json({ error: "Enter a valid workspace, Page ID, token and optional expiry date." }, 400);
    const b = parsed.data;
    const { data: allowed, error: roleError } = await caller.rpc("is_workspace_admin", { _user_id: userId, _workspace_id: b.workspace_id });
    if (roleError || allowed !== true) return json({ error: "Only workspace owners and admins can connect a Page" }, 403);
    const id = pageId(b.page_id);
    if (b.expires_at && Date.parse(b.expires_at) <= Date.now()) return json({ error: "Choose a token expiry in the future." }, 400);
    const key = Deno.env.get("OAUTH_STATE_ENCRYPTION_KEY");
    if (!key) return json({ error: "Secure credential storage is not configured." }, 503);
    await verifyLinkedInPage(b.access_token, id);
    const encrypted = await encryptMeta(JSON.stringify({ access_token: b.access_token }), key);
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { error } = await admin.from("ad_connections").upsert({ workspace_id: b.workspace_id, provider: "linkedin", status: "connected", external_business_id: id, business_name: b.page_name || `LinkedIn Page ${id}`, scopes: ["w_organization_social"], credentials_encrypted: encrypted, token_expires_at: b.expires_at ?? null, is_demo: false, last_error: null, updated_at: new Date().toISOString(), created_by: userId }, { onConflict: "workspace_id,provider" });
    if (error) return json({ error: "The verified connection could not be saved. Please retry." }, 500);
    return json({ connected: true, page_id: id, message: "Page publishing access verified. No public post was created." });
  } catch (e) {
    return json({ error: e instanceof LinkedInError ? e.message : "LinkedIn connection could not be completed. Please retry." }, e instanceof LinkedInError ? 400 : 500);
  }
});