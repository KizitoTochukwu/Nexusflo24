// Shared organic social publishing engine (Facebook Page, Instagram professional, LinkedIn).
// Each destination is claimed atomically before calling the provider, so a retry or a
// parallel cron run can never post the same destination twice.
import { decryptMeta } from "./meta-crypto.ts";
import { LinkedInError, publishLinkedIn } from "./linkedinPublish.ts";

const GRAPH = "https://graph.facebook.com/v22.0";
const MEDIA_BUCKET = "social-media";
const STALE_MS = 15 * 60 * 1000;

type Admin = any;

export type DestinationRow = {
  id: string;
  workspace_id: string;
  post_id: string;
  network: string;
  status: string;
  target_id: string | null;
  caption_override: string | null;
  attempts: number;
  publishing_started_at: string | null;
};

class PublishError extends Error {
  constructor(message: string, public needsReconnect = false) { super(message); }
}

async function graph(path: string, params: Record<string, string>, method: "GET" | "POST" = "GET") {
  const url = new URL(`${GRAPH}/${path}`);
  let res: Response;
  if (method === "GET") {
    url.search = new URLSearchParams(params).toString();
    res = await fetch(url);
  } else {
    res = await fetch(url, { method: "POST", body: new URLSearchParams(params) });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.error) {
    const code = Number(data?.error?.code);
    const permission = [10, 190, 200, 3, 102].includes(code) || (code >= 200 && code < 300);
    throw new PublishError(
      permission
        ? "Meta did not allow posting. Reconnect Meta in Connected Accounts and approve posting to your Page and Instagram."
        : (data?.error?.error_user_msg || data?.error?.message || `Meta request failed (${res.status})`),
      permission,
    );
  }
  return data;
}

async function metaPages(admin: Admin, workspaceId: string) {
  const { data: conn } = await admin.from("ad_connections")
    .select("id, status, credentials_encrypted, is_demo")
    .eq("workspace_id", workspaceId).eq("provider", "meta").maybeSingle();
  if (!conn || conn.is_demo || !conn.credentials_encrypted) {
    throw new PublishError("Connect Meta in Social & Ads → Connected Accounts before posting.", true);
  }
  const key = Deno.env.get("OAUTH_STATE_ENCRYPTION_KEY");
  if (!key) throw new PublishError("Meta publishing is not configured on the server.");
  const { access_token } = JSON.parse(await decryptMeta(conn.credentials_encrypted, key));
  const pages = await graph("me/accounts", {
    fields: "id,name,access_token,instagram_business_account{id,username}",
    limit: "100",
    access_token,
  });
  const list = Array.isArray(pages.data) ? pages.data : [];
  if (!list.length) throw new PublishError("Your Meta login doesn't manage any Facebook Page. Reconnect with a Page admin account.", true);
  return list as Array<{ id: string; name: string; access_token: string; instagram_business_account?: { id: string; username?: string } }>;
}

async function signedMedia(admin: Admin, paths: string[]): Promise<string[]> {
  const out: string[] = [];
  for (const p of paths) {
    const { data, error } = await admin.storage.from(MEDIA_BUCKET).createSignedUrl(p, 60 * 60);
    if (error || !data?.signedUrl) throw new PublishError("An attached image or video could not be read. Re-upload it and retry.");
    out.push(data.signedUrl);
  }
  return out;
}

function captionFor(post: any, dest: DestinationRow) {
  const base = (dest.caption_override?.trim() || post.caption || "").trim();
  return base;
}

async function publishMeta(admin: Admin, post: any, dest: DestinationRow) {
  const pages = await metaPages(admin, post.workspace_id);
  const page = (dest.target_id && dest.network === "facebook" ? pages.find((p) => p.id === dest.target_id) : null)
    ?? (dest.target_id && dest.network === "instagram" ? pages.find((p) => p.instagram_business_account?.id === dest.target_id) : null)
    ?? (dest.network === "instagram" ? pages.find((p) => p.instagram_business_account) : pages[0]);
  if (!page) throw new PublishError("No Instagram professional account is linked to your Facebook Pages.", true);
  const paths: string[] = post.media_urls ?? [];
  const media = await signedMedia(admin, paths);
  const isVideo = paths.length > 0 && /\.(mp4|mov)$/i.test(paths[0]!);
  const caption = captionFor(post, dest);

  if (dest.network === "facebook") {
    const message = post.link_url && media.length ? `${caption}\n\n${post.link_url}` : caption;
    if (media.length && isVideo) {
      const r = await graph(`${page.id}/videos`, { file_url: media[0]!, description: message, access_token: page.access_token }, "POST");
      return { external_post_id: r.id, external_url: `https://www.facebook.com/${r.id}`, target_id: page.id, target_name: page.name };
    }
    if (media.length) {
      const r = await graph(`${page.id}/photos`, { url: media[0]!, caption: message, access_token: page.access_token }, "POST");
      const id = r.post_id || r.id;
      return { external_post_id: id, external_url: `https://www.facebook.com/${id}`, target_id: page.id, target_name: page.name };
    }
    const params: Record<string, string> = { message, access_token: page.access_token };
    if (post.link_url) params["link"] = post.link_url;
    const r = await graph(`${page.id}/feed`, params, "POST");
    return { external_post_id: r.id, external_url: `https://www.facebook.com/${r.id}`, target_id: page.id, target_name: page.name };
  }

  // Instagram
  const ig = page.instagram_business_account!;
  if (!media.length) throw new PublishError("Instagram needs an image or video. Add one to this post and retry Instagram.");
  const container = await graph(`${ig.id}/media`, isVideo
    ? { media_type: "REELS", video_url: media[0]!, caption, share_to_feed: "true", access_token: page.access_token }
    : { image_url: media[0]!, caption, access_token: page.access_token }, "POST");
  // Videos take longer for Instagram to process than images.
  const tries = isVideo ? 40 : 6;
  let ready = false;
  for (let i = 0; i < tries; i++) {
    const s = await graph(container.id, { fields: "status_code", access_token: page.access_token });
    if (s.status_code === "FINISHED") { ready = true; break; }
    if (s.status_code === "ERROR") {
      throw new PublishError(isVideo
        ? "Instagram rejected the video. Use an MP4 (H.264) between 3 seconds and 15 minutes, ideally 9:16, and retry."
        : "Instagram rejected the image. Use a JPEG between 4:5 and 1.91:1 and retry.");
    }
    await new Promise((r) => setTimeout(r, isVideo ? 3000 : 2000));
  }
  if (isVideo && !ready) throw new PublishError("Instagram is still processing the video. Retry Instagram in a few minutes.");
  const pub = await graph(`${ig.id}/media_publish`, { creation_id: container.id, access_token: page.access_token }, "POST");
  let permalink: string | null = null;
  try {
    const m = await graph(pub.id, { fields: "permalink", access_token: page.access_token });
    permalink = m.permalink ?? null;
  } catch { /* link is optional */ }
  return { external_post_id: pub.id, external_url: permalink, target_id: ig.id, target_name: ig.username ? `@${ig.username}` : page.name };
}

async function claim(admin: Admin, dest: DestinationRow): Promise<boolean> {
  const now = new Date().toISOString();
  if (dest.status === "publishing") {
    const started = dest.publishing_started_at ? new Date(dest.publishing_started_at).getTime() : 0;
    if (Date.now() - started < STALE_MS) return false;
  }
  const { data } = await admin.from("social_post_destinations")
    .update({ status: "publishing", publishing_started_at: now, attempts: dest.attempts + 1, last_error: null, updated_at: now })
    .eq("id", dest.id).eq("status", dest.status)
    .select("id").maybeSingle();
  return !!data;
}

export async function rollupPost(admin: Admin, postId: string) {
  const { data: dests } = await admin.from("social_post_destinations").select("status").eq("post_id", postId);
  const s = (dests ?? []).map((d: any) => d.status);
  if (!s.length) return;
  let status = "scheduled";
  if (s.every((x: string) => x === "published")) status = "published";
  else if (s.includes("publishing") || s.includes("pending")) status = "publishing";
  else if (s.includes("published")) status = "partially_published";
  else if (s.every((x: string) => x === "failed")) status = "failed";
  const patch: Record<string, unknown> = { status, updated_at: new Date().toISOString() };
  if (status === "published" || status === "partially_published") patch["published_at"] = new Date().toISOString();
  await admin.from("social_posts").update(patch).eq("id", postId);
}

/** Publishes one destination. Returns its final status. Never posts an already-published destination. */
export async function publishDestination(admin: Admin, dest: DestinationRow) {
  if (dest.status === "published") return "published";
  if (!(await claim(admin, dest))) return "skipped";
  const { data: post } = await admin.from("social_posts").select("*").eq("id", dest.post_id).maybeSingle();
  const now = () => new Date().toISOString();
  try {
    if (!post || post.status === "cancelled") throw new PublishError("This post was cancelled.");
    let result;
    if (dest.network === "facebook" || dest.network === "instagram") result = await publishMeta(admin, post, dest);
    else if (dest.network === "linkedin") result = await publishLinkedIn(admin, post, dest);
    else throw new PublishError("This publishing channel is not supported.");
    await admin.from("social_post_destinations").update({
      status: "published", published_at: now(), last_error: null, updated_at: now(), ...result,
    }).eq("id", dest.id);
    return "published";
  } catch (e) {
    const message = e instanceof Error ? e.message : "Publishing failed";
    await admin.from("social_post_destinations").update({ status: "failed", last_error: message, updated_at: now() }).eq("id", dest.id);
    if (e instanceof PublishError && e.needsReconnect) {
      await admin.from("ad_connections").update({ last_error: message }).eq("workspace_id", dest.workspace_id).eq("provider", "meta");
    }
    if (e instanceof LinkedInError && e.needsReconnect) {
      await admin.from("ad_connections").update({ status: "needs_attention", last_error: message, updated_at: now() }).eq("workspace_id", dest.workspace_id).eq("provider", "linkedin");
    }
    return "failed";
  } finally {
    await rollupPost(admin, dest.post_id);
  }
}

export const DEST_COLUMNS = "id, workspace_id, post_id, network, status, target_id, caption_override, attempts, publishing_started_at";
