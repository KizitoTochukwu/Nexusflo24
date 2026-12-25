// Entry point for workers that the scheduler wakes up.
//
// Signed calls (scheduler key, backend functions, database triggers) always
// run. The older unsigned schedule is tolerated only until the first signed
// run has been seen for that job; after that it is refused for good. While it
// is tolerated it is rate-limited and gets no details back.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { isTrustedCaller } from "./trusted-caller.ts";

export function serveScheduledJob(
  job: string,
  minIntervalSeconds: number,
  corsHeaders: Record<string, string>,
  run: (req: Request) => Promise<Response>,
) {
  Deno.serve(async (req) => {
    if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
    const headers = { ...corsHeaders, "Content-Type": "application/json" };
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    const trusted = await isTrustedCaller(req, admin);
    const { data: allowed, error } = await admin.rpc("scheduler_gate", {
      _job: job, _trusted: trusted, _min_interval_seconds: minIntervalSeconds,
    });
    if (error) console.error(`[${job}] scheduler gate error:`, error.message);
    if (!trusted && allowed !== true) {
      return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403, headers });
    }

    const res = await run(req);
    if (trusted) return res;
    await res.body?.cancel().catch(() => {});
    return new Response(JSON.stringify({ ok: res.ok }), { status: res.ok ? 200 : 500, headers });
  });
}
