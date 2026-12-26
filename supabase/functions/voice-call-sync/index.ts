// Syncs a phone call into the CRM: one contact, a timeline entry and an
// optional opportunity. Called by the voice gateway after a call ends, and by
// the Call Inbox when someone asks to re-sync a call.
import { getCaller, isTrustedCaller } from "../_shared/trusted-caller.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { requireInternalOrWorkspaceMember } from "../_shared/caller-auth.ts";
import { syncCallToCrm } from "../_shared/voiceCrm.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-internal-secret",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false } },
  );

  try {
    const body = await req.json().catch(() => ({}));
    const callSessionId = String(body.call_session_id || "").trim();
    if (!/^[0-9a-f-]{36}$/i.test(callSessionId)) {
      return json({ error: "A valid call_session_id is required" }, 400);
    }

    // Identify the caller before looking anything up, so an anonymous request
    // cannot tell an existing call from a missing one.
    if (!(await isTrustedCaller(req, admin)) && !(await getCaller(req, admin))) {
      return json({ error: "Unauthorized" }, 401);
    }

    const { data: call, error } = await admin
      .from("voice_call_sessions")
      .select("id, workspace_id")
      .eq("id", callSessionId)
      .maybeSingle();
    if (error) return json({ error: "Could not load this call" }, 500);
    if (!call) return json({ error: "Call not found" }, 404);

    const denied = await requireInternalOrWorkspaceMember(req, admin, call.workspace_id);
    if (denied) return json({ error: "Call not found" }, 404);

    const result = await syncCallToCrm(admin, callSessionId);
    return json({ ok: true, ...result });
  } catch (err) {
    console.error("[voice-call-sync] failed", String(err));
    return json({ error: err instanceof Error ? err.message : "Unexpected error" }, 500);
  }
});
