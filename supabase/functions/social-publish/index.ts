// Workspace admins publish a post now, or retry one failed network, from the dashboard.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3.23.8";
import { DEST_COLUMNS, publishDestination, rollupPost } from "../_shared/socialPublish.ts";

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("publish_now"), post_id: z.string().uuid() }),
  z.object({ action: z.literal("retry"), destination_id: z.string().uuid() }),
]);

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7) : "";
  if (!token) return json({ error: "Sign in required" }, 401);

  const url = Deno.env.get("SUPABASE_URL")!;
  const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
  const { data: claims } = await userClient.auth.getClaims(token);
  const userId = claims?.claims?.sub;
  if (!userId) return json({ error: "Invalid session" }, 401);

  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  let q = admin.from("social_post_destinations").select(DEST_COLUMNS);
  q = parsed.data.action === "retry" ? q.eq("id", parsed.data.destination_id) : q.eq("post_id", parsed.data.post_id);
  const { data: dests, error } = await q;
  if (error) return json({ error: "Could not load the post" }, 500);
  if (!dests?.length) return json({ error: "Post not found" }, 404);

  const workspaceId = dests[0].workspace_id;
  const { data: isAdmin } = await admin.rpc("is_workspace_admin", { _user_id: userId, _workspace_id: workspaceId });
  if (isAdmin !== true) return json({ error: "Only workspace owners and admins can publish" }, 403);

  const postId = dests[0].post_id;
  const { data: post } = await admin.from("social_posts").select("status").eq("id", postId).maybeSingle();
  if (!post || post.status === "cancelled") return json({ error: "This post was cancelled" }, 409);

  // Only unpublished destinations are touched; published ones are never re-posted.
  const targets = dests.filter((d: any) =>
    parsed.data.action === "retry" ? d.status === "failed" : ["draft", "pending", "failed"].includes(d.status));
  if (!targets.length) return json({ results: [], message: "Nothing left to publish" });

  // Drafts become pending first so the claim step can pick them up.
  const draftIds = targets.filter((d: any) => d.status === "draft").map((d: any) => d.id);
  if (draftIds.length) {
    await admin.from("social_post_destinations").update({ status: "pending" }).in("id", draftIds).eq("status", "draft");
    targets.forEach((d: any) => { if (d.status === "draft") d.status = "pending"; });
  }
  await admin.from("social_posts").update({ updated_by: userId }).eq("id", postId);

  const results = [];
  for (const d of targets) results.push({ id: d.id, network: d.network, status: await publishDestination(admin, d) });
  await rollupPost(admin, postId);
  return json({ results });
});
