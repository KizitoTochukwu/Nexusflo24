// Scheduled worker: publishes posts whose scheduled time has arrived.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { authenticateCronRequest } from "../_shared/cron-auth.ts";
import { DEST_COLUMNS, publishDestination } from "../_shared/socialPublish.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const denied = authenticateCronRequest(req);
  if (denied) return denied;

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: posts } = await admin.from("social_posts")
    .select("id").in("status", ["scheduled", "publishing"])
    .lte("scheduled_at", new Date().toISOString())
    .order("scheduled_at", { ascending: true }).limit(25);
  const ids = (posts ?? []).map((p: any) => p.id);
  let published = 0, failed = 0;
  if (ids.length) {
    const { data: dests } = await admin.from("social_post_destinations")
      .select(DEST_COLUMNS).in("post_id", ids).in("status", ["pending", "publishing"]);
    for (const d of dests ?? []) {
      const r = await publishDestination(admin, d as any);
      if (r === "published") published++; else if (r === "failed") failed++;
    }
  }
  return new Response(JSON.stringify({ posts: ids.length, published, failed }), {
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
});
