// Wakes a backend worker on behalf of the scheduler. The scheduler's own
// signed request is checked here and passed on unchanged, so the worker can
// check it again and never has to trust an unsigned call.
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

const WORKERS = ["process-scheduled-jobs", "automations-recover", "cold-lead-reactivation"] as const;
export type ScheduledWorker = (typeof WORKERS)[number];

export async function forwardScheduledJob(request: Request, worker: ScheduledWorker): Promise<Response> {
  const authFailure = await authenticateCronRequest(request);
  if (authFailure) return authFailure;

  const baseUrl = process.env["SUPABASE_URL"] ?? process.env["VITE_SUPABASE_URL"];
  const authorization = request.headers.get("authorization");
  if (!baseUrl || !authorization) return new Response("Server configuration error", { status: 500 });

  try {
    const res = await fetch(`${baseUrl}/functions/v1/${worker}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: authorization },
      body: JSON.stringify({ source: "cron" }),
    });
    await res.body?.cancel();
    return Response.json({ ok: res.ok, status: res.status }, { status: res.ok ? 200 : 502 });
  } catch (err) {
    console.error(`[scheduled-job] ${worker} could not be reached`, err);
    return Response.json({ ok: false }, { status: 502 });
  }
}
