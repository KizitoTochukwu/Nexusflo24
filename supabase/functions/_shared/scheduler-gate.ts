// Entry point for workers that the scheduler wakes up.
//
// Only signed calls (scheduler key, backend functions, database triggers)
// run. Anything unsigned is refused before any work starts.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { isTrustedCaller } from "./trusted-caller.ts";

export function serveScheduledJob(
  job: string,
  corsHeaders: Record<string, string>,
  run: (req: Request) => Promise<Response>,
) {
  Deno.serve(async (req) => {
    if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
    const headers = { ...corsHeaders, "Content-Type": "application/json" };
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    if (!(await isTrustedCaller(req, admin))) {
      return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403, headers });
    }

    // Records when the signed schedule last ran; never blocks the job.
    const { error } = await admin.rpc("scheduler_gate", {
      _job: job, _trusted: true, _min_interval_seconds: 0,
    });
    if (error) console.error(`[${job}] scheduler record error:`, error.message);

    return await run(req);
  });
}
