// AI Promo Video: product photo + description -> short promo clip (ByteDance Seedance via Lovable AI Gateway).
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";
import { generateVideo, getVideo, downloadVideo, GatewayError } from "@lovable.dev/ai-gateway";
import type {} from "../../../src/ai-gateway.types.ts";
import { canExpireLock, ownsJobLock, isVideoFilename, type VideoLock } from "./jobState.ts";

const MODEL = "bytedance/seedance-2.5";
const BUCKET = "promo-videos";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

// Seedance accepts images with every side 300–6000 px and a width/height ratio of 0.4–2.5.
const MIN_SIDE = 300, MAX_SIDE = 6000, MIN_RATIO = 0.4, MAX_RATIO = 2.5;

/** Reads width/height from a PNG, JPEG or WebP data URL header without decoding the whole image. */
function imageSize(dataUrl: string): { w: number; h: number } | null {
  const b64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  let bytes: Uint8Array;
  try { bytes = Uint8Array.from(atob(b64.slice(0, 400_000)), (c) => c.charCodeAt(0)); } catch { return null; }
  const u16 = (i: number) => (bytes[i] << 8) | bytes[i + 1];
  const u16le = (i: number) => bytes[i] | (bytes[i + 1] << 8);
  const u24le = (i: number) => bytes[i] | (bytes[i + 1] << 8) | (bytes[i + 2] << 16);
  // PNG
  if (bytes[0] === 0x89 && bytes[1] === 0x50) {
    const u32 = (i: number) => ((bytes[i] << 24) >>> 0) + (bytes[i + 1] << 16) + (bytes[i + 2] << 8) + bytes[i + 3];
    return { w: u32(16), h: u32(20) };
  }
  // JPEG: walk segments to the first SOF marker
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let i = 2;
    while (i + 9 < bytes.length) {
      if (bytes[i] !== 0xff) { i++; continue; }
      const m = bytes[i + 1];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: u16(i + 5), w: u16(i + 7) };
      i += 2 + u16(i + 2);
    }
    return null;
  }
  // WebP (RIFF....WEBP)
  if (bytes[0] === 0x52 && bytes[8] === 0x57 && bytes[9] === 0x45) {
    const chunk = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
    if (chunk === "VP8X") return { w: u24le(24) + 1, h: u24le(27) + 1 };
    if (chunk === "VP8 ") return { w: u16le(26) & 0x3fff, h: u16le(28) & 0x3fff };
    if (chunk === "VP8L") {
      const b = bytes.subarray(21, 25);
      return { w: 1 + (((b[1] & 0x3f) << 8) | b[0]), h: 1 + (((b[3] & 0xf) << 10) | (b[2] << 2) | ((b[1] & 0xc0) >> 6)) };
    }
  }
  return null;
}

function imageProblem(dataUrl: string): string | null {
  const size = imageSize(dataUrl);
  if (!size) return null; // unknown format: let the model decide
  const { w, h } = size;
  if (Math.min(w, h) < MIN_SIDE) return `This photo is too small (${w}×${h}px). Each side must be at least ${MIN_SIDE}px — upload a larger photo.`;
  if (Math.max(w, h) > MAX_SIDE) return `This photo is too large (${w}×${h}px). Each side must be at most ${MAX_SIDE}px.`;
  const r = w / h;
  if (r < MIN_RATIO || r > MAX_RATIO) return `This photo is too wide or too tall (${w}×${h}px). Use a photo closer to square, portrait or landscape.`;
  return null;
}

/** Turns the model's short failure codes into plain advice. */
function friendlyFailure(code: string | undefined, message: string | undefined): string {
  const m = (message ?? "").toLowerCase();
  if (code === "moderation_blocked" || code === "content_filtered" || m.includes("moderation") || m.includes("sensitive"))
    return "The video model blocked this photo or description for safety reasons. Try a different photo or wording.";
  if (m.includes("user input error") || code === "invalid_request")
    return "The video model could not use this photo or description. Try a clear photo at least 300×300px, avoid very wide or tall images, and keep the description short and simple.";
  return (message || "Video generation failed.") + " Please try again with a different photo.";
}

const Body = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create"),
    workspace_id: z.string().uuid(),
    image: z.string().startsWith("data:image/").max(8_000_000),
    mode: z.enum(["promo", "animate"]).default("promo"),
    product_name: z.string().trim().max(120).default(""),
    description: z.string().trim().max(1000).default(""),
    duration: z.union([z.literal(5), z.literal(10)]),
    resolution: z.enum(["480p", "720p"]),
    aspect_ratio: z.enum(["16:9", "9:16", "1:1"]),
    generate_audio: z.boolean(),
  }),
  z.object({ action: z.literal("status"), workspace_id: z.string().uuid(), video_id: z.string().regex(/^[\w-]{1,128}$/) }),
  z.object({ action: z.literal("list"), workspace_id: z.string().uuid() }),
  z.object({ action: z.literal("delete"), workspace_id: z.string().uuid(), name: z.string().refine(isVideoFilename) }),
]);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const token = req.headers.get("Authorization")?.replace("Bearer ", "");
    if (!token) return json({ error: "Please sign in." }, 401);
    const url = Deno.env.get("SUPABASE_URL")!;
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: claims, error: authErr } = await admin.auth.getClaims(token);
    const userId = claims?.claims?.sub;
    if (authErr || !userId) return json({ error: "Please sign in." }, 401);

    const parsed = Body.safeParse(await req.json());
    if (!parsed.success) return json({ error: "Invalid request", details: parsed.error.flatten().fieldErrors }, 400);
    const b = parsed.data;

    const { data: isAdmin } = await admin.rpc("is_workspace_admin", { _user_id: userId, _workspace_id: b.workspace_id });
    if (!isAdmin) return json({ error: "Only workspace admins can use AI Video Studio." }, 403);

    const store = admin.storage.from(BUCKET);
    const lockPath = `${b.workspace_id}/.lock.json`;
    const LockSchema = z.object({ at: z.number(), by: z.string(), request_id: z.string().default("legacy"), video_id: z.string().optional() });
    const MetadataSchema = z.object({ product_name: z.string(), duration: z.number(), created_at: z.string(), mode: z.enum(["promo", "animate"]).optional(), description: z.string().optional(), aspect_ratio: z.string().optional(), resolution: z.string().optional(), generate_audio: z.boolean().optional() });
    const readLock = async (): Promise<VideoLock | null> => {
      const { data, error } = await store.download(lockPath);
      if (error) {
        if (String(error.message).toLowerCase().includes("not found") || String(error.message).toLowerCase().includes("object not found")) return null;
        throw new Error("Could not check the active video. Please try again.");
      }
      return data ? LockSchema.parse(JSON.parse(await data.text())) : null;
    };
    const clearLock = async (videoId?: string, requestId?: string) => {
      const lock = await readLock();
      if (lock && ((videoId && ownsJobLock(lock, videoId)) || (requestId && lock.request_id === requestId))) {
        const { error } = await store.remove([lockPath]);
        if (error) throw new Error("Could not release the video lock. Please return to the studio to retry.");
      }
    };
    const saveJson = async (path: string, value: unknown, upsert = true) => {
      const { error } = await store.upload(path, new Blob([JSON.stringify(value)], { type: "application/json" }), { upsert });
      if (error) throw new Error("Could not save video details. Please return to the studio to retry.");
    };

    if (b.action === "list") {
      const { data: files, error } = await store.list(b.workspace_id, { limit: 1000, sortBy: { column: "created_at", order: "desc" } });
      if (error) throw new Error("Could not load your videos. Please try again.");
      const items = await Promise.all((files ?? []).filter((f) => isVideoFilename(f.name)).map(async (f) => {
        const { data } = await store.createSignedUrl(`${b.workspace_id}/${f.name}`, 3600);
        const { data: meta } = await store.download(`${b.workspace_id}/${f.name.replace(/\.mp4$/, ".json")}`);
        const parsedMeta = meta ? MetadataSchema.safeParse(JSON.parse(await meta.text())) : null;
        return { name: f.name, created_at: f.created_at, url: data?.signedUrl ?? null, ...(parsedMeta?.success ? parsedMeta.data : {}) };
      }));
      let lock = await readLock();
      if (lock && canExpireLock(lock, Date.now())) {
        await clearLock(undefined, lock.request_id);
        lock = null;
      }
      return json({ items, active_job: lock ? { video_id: lock.video_id ?? null, started_at: lock.at } : null });
    }

    if (b.action === "delete") {
      const videoId = b.name.replace(/\.mp4$/, "");
      if (ownsJobLock(await readLock(), videoId)) return json({ error: "Please wait until this video finishes saving." }, 409);
      const { error } = await store.remove([`${b.workspace_id}/${b.name}`, `${b.workspace_id}/${videoId}.json`]);
      if (error) throw new Error("Could not delete the video. Please try again.");
      return json({ success: true });
    }

    if (b.action === "create") {
      if (b.mode === "promo" && (!b.product_name || b.description.length < 5)) return json({ error: "Add a product name and short description." }, 400);
      const problem = imageProblem(b.image);
      if (problem) return json({ error: problem }, 400);
      const animate = b.mode === "animate";
      const prompt = animate
        ? `Bring this image to life as a short, natural video clip. Keep the scene, subjects, colours and composition faithful to the image. ${b.description || "Subtle natural motion and a gentle cinematic camera move."} ` + (b.generate_audio ? "Fitting ambient sound, no speech." : "")
        : `A polished commercial promo video for "${b.product_name}". The product from [Image1] is the hero of every shot and keeps its exact shape, colours, logo and packaging. ` +
        `${b.description} Smooth cinematic camera movement slowly orbiting and pushing in on the product, soft studio lighting with gentle reflections, clean premium background, shallow depth of field. ` +
        (b.generate_audio ? "Upbeat modern background music, no speech." : "");
      const lock: VideoLock = { at: Date.now(), by: userId, request_id: crypto.randomUUID() };
      const takeLock = () => store.upload(lockPath, new Blob([JSON.stringify(lock)], { type: "application/json" }), { upsert: false });
      let { error: lockErr } = await takeLock();
      if (lockErr) {
        const current = await readLock();
        if (!current || !canExpireLock(current, Date.now())) return json({ error: "A video is already generating. Return to the studio to resume it." }, 409);
        await clearLock(undefined, current.request_id);
        ({ error: lockErr } = await takeLock());
        if (lockErr) return json({ error: "A video is already generating. Return to the studio to resume it." }, 409);
      }
      try {
        const job = await generateVideo({
          model: MODEL,
          input: { prompt, ...(animate ? { image: b.image } : { reference_images: [b.image] }), duration: b.duration,
            resolution: b.resolution, aspect_ratio: animate ? "adaptive" : b.aspect_ratio, generate_audio: b.generate_audio },
        });
        lock.video_id = job.id;
        await saveJson(lockPath, lock);
        await saveJson(`${b.workspace_id}/${job.id}.json`, { product_name: b.product_name || "Animated image", duration: b.duration, created_at: new Date(lock.at).toISOString(), mode: b.mode, description: b.description, aspect_ratio: animate ? "adaptive" : b.aspect_ratio, resolution: b.resolution, generate_audio: b.generate_audio });
        return json({ video_id: job.id, started_at: lock.at, status: job.status, progress: job.progress ?? 0 });
      } catch (e) {
        // An ambiguous network failure may have started a paid job: never replay creation automatically.
        if (e instanceof GatewayError && e.ids?.jobId) {
          lock.video_id = e.ids.jobId;
          await saveJson(lockPath, lock);
        } else if (e instanceof GatewayError && e.outcome !== "unknown") {
          await clearLock(undefined, lock.request_id);
        }
        throw e;
      }
    }

    const path = `${b.workspace_id}/${b.video_id}.mp4`;
    const signed = async () => (await store.createSignedUrl(path, 3600)).data?.signedUrl ?? null;
    const existing = await signed();
    if (existing) {
      await clearLock(b.video_id);
      return json({ status: "completed", progress: 100, url: existing });
    }
    // A workspace may check only a job that it created, never another workspace's gateway ID.
    const lock = await readLock();
    const { data: metadata } = await store.download(`${b.workspace_id}/${b.video_id}.json`);
    if (!ownsJobLock(lock, b.video_id) && !metadata) return json({ error: "Video not found in this workspace." }, 404);
    const job = z.object({ status: z.enum(["queued", "in_progress", "completed", "failed"]), progress: z.number().optional(), error: z.object({ code: z.string().optional(), message: z.string().optional() }).optional() }).parse(await getVideo(b.video_id));
    if (job.status === "failed") {
      await clearLock(b.video_id);
      return json({ status: "failed", error: friendlyFailure(job.error?.code, job.error?.message) });
    }
    if (job.status !== "completed") return json({ status: job.status, progress: job.progress ?? 0 });

    const content = await downloadVideo(b.video_id);
    const bytes = new Uint8Array(await content.arrayBuffer());
    const { error: upErr } = await store.upload(path, bytes, { contentType: "video/mp4", upsert: true });
    if (upErr) return json({ error: "Video finished but could not be saved. Return to the studio to retry saving." }, 500);
    const savedUrl = await signed();
    if (!savedUrl) return json({ error: "Video saved but preview is unavailable. Please try again." }, 500);
    await clearLock(b.video_id);
    return json({ status: "completed", progress: 100, url: savedUrl });
  } catch (e) {
    if (e instanceof GatewayError) {
      console.error("generate-promo-video gateway error", { code: e.code, jobId: e.ids?.jobId });
      const error = e.code === "payment_required" ? "Not enough AI credits to make this video."
        : e.code === "rate_limited" ? "Too many videos are being made right now. Please try again later."
        : e.outcome === "unknown" ? "The connection was interrupted. Your video may still be generating; return to the studio before trying again."
        : friendlyFailure(String(e.remote?.code ?? ""), e.message);
      return json({ error }, e.httpStatus && e.httpStatus >= 400 && e.httpStatus < 600 ? e.httpStatus : 502);
    }
    console.error("generate-promo-video error", e instanceof Error ? e.message : "Unknown error");
    return json({ error: e instanceof Error ? e.message : "Something went wrong." }, 500);
  }
});
