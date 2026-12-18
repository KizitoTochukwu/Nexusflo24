// Workspace-owned LinkedIn Page tokens only; never use the shared personal token.
import { decryptMeta } from "./meta-crypto.ts";

export class LinkedInError extends Error {
  constructor(message: string, public needsReconnect = false) { super(message); }
}

export function pageId(value: string): string {
  const id = value.trim().replace(/^urn:li:organization:/, "");
  if (!/^[1-9]\d{0,19}$/.test(id)) throw new LinkedInError("Enter the numeric LinkedIn Page ID, not its name or URL.");
  return id;
}

export async function linkedinRequest(token: string, path: string, body?: unknown) {
  let response: Response;
  try {
    response = await fetch(`https://api.linkedin.com/rest/${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { Authorization: `Bearer ${token}`, "Linkedin-Version": "202610", "X-Restli-Protocol-Version": "2.0.0", "Content-Type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(30_000),
    });
  } catch { throw new LinkedInError("LinkedIn could not be reached. Please retry."); }
  // Provider responses may echo secrets. Never expose or log their raw contents.
  if (!response.ok) {
    await response.body?.cancel();
    if (response.status === 401) throw new LinkedInError("LinkedIn access expired or is invalid. Replace the Page token in Connected Accounts.", true);
    if (response.status === 403) throw new LinkedInError("LinkedIn denied Page publishing. Your token needs w_organization_social, approved Community Management access and a permitted Page role.", true);
    if (response.status === 429) throw new LinkedInError("LinkedIn's request limit was reached. Please retry later.");
    throw new LinkedInError(`LinkedIn rejected this request (${response.status}). Check the Page ID and attached media, then retry.`);
  }
  const data = await response.json().catch(() => ({}));
  return { data, id: response.headers.get("x-restli-id") };
}

/** Verify actual write access without uploading content or creating a public post. */
export async function verifyLinkedInPage(token: string, id: string) {
  const { data } = await linkedinRequest(token, "images?action=initializeUpload", {
    initializeUploadRequest: { owner: `urn:li:organization:${pageId(id)}` },
  });
  if (!data?.value?.image || !data?.value?.uploadUrl) throw new LinkedInError("LinkedIn did not confirm Page publishing access.");
}

function uploadUrl(value: string) {
  let u: URL;
  try { u = new URL(value); } catch { throw new LinkedInError("LinkedIn returned an invalid upload destination."); }
  if (u.protocol !== "https:" || !["linkedin.com", "licdn.com"].some(h => u.hostname === h || u.hostname.endsWith(`.${h}`))) {
    throw new LinkedInError("LinkedIn returned an invalid upload destination.");
  }
  return u.href;
}

async function upload(value: string, bytes: Blob) {
  let r: Response;
  try { r = await fetch(uploadUrl(value), { method: "PUT", headers: { "Content-Type": "application/octet-stream" }, body: bytes, redirect: "error", signal: AbortSignal.timeout(60_000) }); }
  catch (e) { if (e instanceof LinkedInError) throw e; throw new LinkedInError("LinkedIn media upload failed. Retry this channel."); }
  if (!r.ok) throw new LinkedInError(`LinkedIn media upload failed (${r.status}). Retry this channel.`);
  return r.headers.get("etag");
}

export async function publishLinkedIn(admin: any, post: any, dest: any) {
  const { data: conn, error } = await admin.from("ad_connections")
    .select("id,status,is_demo,credentials_encrypted,external_business_id,business_name,token_expires_at")
    .eq("workspace_id", dest.workspace_id).eq("provider", "linkedin").maybeSingle();
  if (error || !conn || conn.is_demo || conn.status !== "connected" || !conn.credentials_encrypted) {
    throw new LinkedInError("Connect your LinkedIn Page in Social & Ads → Connected Accounts before posting.", true);
  }
  if (conn.token_expires_at && Date.parse(conn.token_expires_at) <= Date.now()) throw new LinkedInError("Your LinkedIn token has expired. Replace it in Connected Accounts.", true);
  const key = Deno.env.get("OAUTH_STATE_ENCRYPTION_KEY");
  if (!key) throw new LinkedInError("LinkedIn credential protection is not configured.");
  let token: string;
  try { token = JSON.parse(await decryptMeta(conn.credentials_encrypted, key)).access_token; }
  catch { throw new LinkedInError("LinkedIn credentials could not be opened. Reconnect your Page.", true); }
  if (!token) throw new LinkedInError("Reconnect your LinkedIn Page.", true);
  const id = pageId(conn.external_business_id ?? "");
  if (dest.target_id && pageId(dest.target_id) !== id) throw new LinkedInError("This post targets a different LinkedIn Page. Restore that Page connection before retrying.");
  const owner = `urn:li:organization:${id}`;
  const caption = (dest.caption_override?.trim() || post.caption?.trim() || "");
  const commentary = post.link_url ? `${caption}\n\n${post.link_url}` : caption;
  if (!caption || commentary.length > 3000) throw new LinkedInError("LinkedIn needs a caption of at most 3,000 characters, including the link.");
  const paths: string[] = post.media_urls ?? [];
  if (paths.length > 1) throw new LinkedInError("LinkedIn supports one image or video per post here.");
  let mediaId: string | undefined;
  if (paths.length) {
    const path = paths[0];
    if (!path!.startsWith(`${dest.workspace_id}/`) || path!.split("/").includes("..")) throw new LinkedInError("The attached media does not belong to this workspace.");
    const { data: blob, error: readError } = await admin.storage.from("social-media").download(path);
    if (readError || !blob) throw new LinkedInError("The attached media could not be read. Re-upload it and retry.");
    const video = /\.(mp4|mov)$/i.test(path!);
    if (blob.size > (video ? 100 : 8) * 1024 * 1024) throw new LinkedInError("The attached media exceeds the upload limit.");
    const kind = video ? "videos" : "images";
    const { data } = await linkedinRequest(token, `${kind}?action=initializeUpload`, {
      initializeUploadRequest: video ? { owner, fileSizeBytes: blob.size, uploadCaptions: false, uploadThumbnail: false } : { owner },
    });
    const value = data?.value;
    mediaId = video ? value?.video : value?.image;
    if (!mediaId) throw new LinkedInError("LinkedIn did not accept the media upload.");
    if (video) {
      if (!value.uploadInstructions?.length) throw new LinkedInError("LinkedIn did not provide video upload instructions.");
      const parts: string[] = [];
      for (const p of value.uploadInstructions) {
        if (!Number.isInteger(p.firstByte) || !Number.isInteger(p.lastByte) || p.firstByte < 0 || p.lastByte < p.firstByte || p.lastByte >= blob.size) throw new LinkedInError("LinkedIn returned invalid video upload instructions.");
        const etag = await upload(p.uploadUrl, blob.slice(p.firstByte, p.lastByte + 1));
        if (!etag) throw new LinkedInError("LinkedIn did not confirm the uploaded video part.");
        parts.push(etag);
      }
      await linkedinRequest(token, "videos?action=finalizeUpload", { finalizeUploadRequest: { video: mediaId, uploadToken: value.uploadToken ?? "", uploadedPartIds: parts } });
    } else await upload(value.uploadUrl, blob);
    let ready = false;
    for (let attempt = 0; attempt < 10; attempt++) {
      const { data: state } = await linkedinRequest(token, `${kind}/${encodeURIComponent(mediaId)}`);
      if (state.status === "AVAILABLE") { ready = true; break; }
      if (["PROCESSING_FAILED", "FAILED"].includes(state.status)) throw new LinkedInError("LinkedIn could not process this media. Try a different file.");
      if (attempt < 9) await new Promise(r => setTimeout(r, 2000));
    }
    if (!ready) throw new LinkedInError("LinkedIn is still processing the media. Retry this channel in a few minutes.");
  }
  const { id: remoteId, data } = await linkedinRequest(token, "posts", {
    author: owner, commentary, visibility: "PUBLIC",
    distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
    lifecycleState: "PUBLISHED", isReshareDisabledByAuthor: false,
    ...(mediaId ? { content: { media: { id: mediaId } } } : {}),
  });
  const externalId = remoteId || data.id;
  if (!externalId) throw new LinkedInError("LinkedIn did not return a post ID. Check your Page before retrying to avoid a duplicate.");
  return { external_post_id: externalId, external_url: `https://www.linkedin.com/feed/update/${encodeURIComponent(externalId)}/`, target_id: id, target_name: conn.business_name || `LinkedIn Page ${id}` };
}