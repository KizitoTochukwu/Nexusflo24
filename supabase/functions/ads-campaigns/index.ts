// Guided paid campaigns for a workspace's own Meta ad account.
// Drafts never touch Meta. "Launch" requires an explicit spend confirmation from a workspace admin,
// builds the campaign → ad set → creative → ad chain paused, then activates it. Every Meta object ID is
// saved as soon as it exists, so a retry after a timeout resumes instead of creating duplicates.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3.23.8";
import { encodeBase64 } from "jsr:@std/encoding@1/base64";
import { graph, mapStatus, MetaError, metaToken } from "../_shared/metaAds.ts";
import {
  CTA_OPTIONS, campaignUtmTag, isBudgetIncrease, isWorkspaceVideoPath, toMinorUnits, validateCampaign, withUtm, type CampaignDraft,
} from "../_shared/adCampaignRules.ts";

const Draft = z.object({
  name: z.string().max(200),
  ad_account_id: z.string().uuid().or(z.literal("")),
  destination_url: z.string().max(2048),
  headline: z.string().max(255),
  primary_text: z.string().max(2000),
  description: z.string().max(255).optional(),
  cta: z.enum(CTA_OPTIONS),
  image_path: z.string().max(500).nullable(),
  media_type: z.enum(["image", "video"]).optional(),
  video_path: z.string().max(300).nullable().optional(),
  countries: z.array(z.string().regex(/^[A-Z]{2}$/)).max(25),
  age_min: z.number().int().min(13).max(65),
  age_max: z.number().int().min(13).max(65),
  facebook_feed: z.boolean(),
  instagram_feed: z.boolean(),
  budget_type: z.enum(["daily", "lifetime"]),
  budget_amount: z.number().min(0).max(100_000_000),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  page_id: z.string().max(64).nullable().optional(),
  instagram_actor_id: z.string().max(64).nullable().optional(),
});

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("assets"), workspace_id: z.string().uuid() }),
  z.object({ action: z.literal("save_draft"), workspace_id: z.string().uuid(), client_request_id: z.string().uuid(), campaign_id: z.string().uuid().optional(), draft: Draft }),
  z.object({ action: z.literal("launch"), campaign_id: z.string().uuid(), confirm_spend: z.literal(true) }),
  z.object({ action: z.literal("set_status"), campaign_id: z.string().uuid(), status: z.enum(["paused", "active"]), confirm_spend: z.boolean().optional() }),
  z.object({ action: z.literal("update_budget"), campaign_id: z.string().uuid(), budget_amount: z.number().positive(), confirm_increase: z.boolean().optional() }),
  z.object({ action: z.literal("delete_draft"), campaign_id: z.string().uuid() }),
]);

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const MEDIA_BUCKET = "social-media";
const VIDEO_BUCKET = "promo-videos"; // AI Video Studio, private per workspace folder

/** Meta processes uploaded videos before an ad can use them; wait briefly, then let a retry resume. */
async function waitForMetaVideo(videoId: string, token: string, maxMs = 75_000): Promise<string> {
  const until = Date.now() + maxMs;
  while (true) {
    const v = await graph(videoId, { fields: "status", access_token: token });
    const state = v?.status?.video_status;
    if (state === "ready") break;
    if (state === "error") throw new MetaError("Meta couldn't process this video. Choose another clip and try again.");
    if (Date.now() > until) throw new MetaError("Meta is still processing your video. Wait a minute, then press Launch again — it continues where it stopped.");
    await new Promise((r) => setTimeout(r, 5000));
  }
  const thumbs = await graph(`${videoId}/thumbnails`, { access_token: token });
  const list = thumbs?.data ?? [];
  const thumb = (list.find((x: any) => x.is_preferred) ?? list[0])?.uri;
  if (!thumb) throw new MetaError("Meta hasn't made a cover image for this video yet. Wait a minute, then press Launch again.");
  return thumb;
}

function draftFromRow(c: any): CampaignDraft {
  const cr = c.creative ?? {}, t = c.targeting ?? {}, p = c.placements ?? {};
  return {
    name: c.name, ad_account_id: c.ad_account_id ?? "", destination_url: c.destination_url ?? "",
    headline: cr.headline ?? "", primary_text: cr.primary_text ?? "", description: cr.description ?? "",
    cta: cr.cta ?? "LEARN_MORE", image_path: cr.image_path ?? null,
    media_type: cr.media_type === "video" ? "video" : "image", video_path: cr.video_path ?? null,
    countries: t.countries ?? [], age_min: t.age_min ?? 18, age_max: t.age_max ?? 65,
    facebook_feed: !!p.facebook_feed, instagram_feed: !!p.instagram_feed,
    budget_type: c.budget_type === "lifetime" ? "lifetime" : "daily", budget_amount: Number(c.budget_amount),
    start_date: c.start_date, end_date: c.end_date,
  };
}

async function log(admin: any, c: any, status: string, message: string, details: Record<string, unknown> = {}) {
  await admin.from("ad_sync_logs").insert({
    workspace_id: c.workspace_id, provider: "meta", status, message, records_synced: 0,
    technical_details: { campaign_id: c.id, ...details }, finished_at: new Date().toISOString(),
  }).then(() => undefined, () => undefined);
}

/** True when a stored image path sits inside this workspace's own folder. */
function isWorkspaceMediaPath(path: string, workspaceId: string): boolean {
  return path.startsWith(`${workspaceId}/`) && !path.includes("..") && !path.includes("//") && !path.includes("\\");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7) : "";
  if (!token) return json({ error: "Sign in required" }, 401);
  const url = Deno.env.get("SUPABASE_URL")!;
  const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
  const { data: claims } = await userClient.auth.getClaims(token);
  const userId = claims?.claims?.sub as string | undefined;
  if (!userId) return json({ error: "Invalid session" }, 401);

  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);
  const body = parsed.data;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  // Resolve workspace + campaign, then enforce admin rights on the server.
  let campaign: any = null;
  let workspaceId: string;
  if ("campaign_id" in body && body.campaign_id) {
    const { data } = await admin.from("ad_campaigns").select("*").eq("id", body.campaign_id).maybeSingle();
    if (!data) return json({ error: "Campaign not found" }, 404);
    if ("workspace_id" in body && body.workspace_id !== data.workspace_id) return json({ error: "Campaign not found" }, 404);
    campaign = data; workspaceId = data.workspace_id;
  } else workspaceId = (body as any).workspace_id;
  const { data: isAdmin } = await admin.rpc("is_workspace_admin", { _user_id: userId, _workspace_id: workspaceId });
  if (isAdmin !== true) return json({ error: "Only workspace owners and admins can manage paid campaigns" }, 403);

  try {
    if (body.action === "assets") {
      const { token: t, scopes } = await metaToken(admin, workspaceId);
      const pages = await graph("me/accounts", { fields: "id,name,instagram_business_account{id,username}", limit: "100", access_token: t });
      return json({
        can_manage_ads: scopes.includes("ads_management"),
        pages: (pages.data ?? []).map((p: any) => ({
          id: p.id, name: p.name,
          instagram: p.instagram_business_account ? { id: p.instagram_business_account.id, username: p.instagram_business_account.username ?? null } : null,
        })),
      });
    }

    if (body.action === "save_draft") {
      const d = body.draft;
      if (campaign && !["draft", "failed"].includes(campaign.status)) return json({ error: "Only drafts can be edited here" }, 409);
      if (d.media_type === "video" && d.video_path && !isWorkspaceVideoPath(d.video_path, workspaceId)) {
        return json({ error: "Choose a video from this workspace's AI Video Studio" }, 400);
      }
      if (d.image_path && !isWorkspaceMediaPath(d.image_path, workspaceId)) {
        return json({ error: "Choose an image uploaded to this workspace" }, 400);
      }
      let account: any = null;
      if (d.ad_account_id) {
        const { data } = await admin.from("ad_accounts").select("id, currency, workspace_id, provider")
          .eq("id", d.ad_account_id).maybeSingle();
        if (!data || data.workspace_id !== workspaceId || data.provider !== "meta") return json({ error: "Choose one of this workspace's Meta ad accounts" }, 400);
        account = data;
      }
      const row = {
        workspace_id: workspaceId, provider: "meta", source: "nexusflo", name: d.name.trim() || "Untitled campaign",
        status: "draft", objective: "OUTCOME_TRAFFIC", sub_channel: [d.facebook_feed && "facebook", d.instagram_feed && "instagram"].filter(Boolean).join("+") || null,
        ad_account_id: account?.id ?? null, currency: account?.currency ?? "GBP",
        budget_type: d.budget_type, budget_amount: d.budget_amount, start_date: d.start_date, end_date: d.end_date,
        destination_url: d.destination_url, page_id: d.page_id ?? null, instagram_actor_id: d.instagram_actor_id ?? null,
        placements: { facebook_feed: d.facebook_feed, instagram_feed: d.instagram_feed },
        targeting: { countries: d.countries, age_min: d.age_min, age_max: d.age_max },
        audience_summary: { countries: d.countries, age: `${d.age_min}–${d.age_max === 65 ? "65+" : d.age_max}` },
        creative: { headline: d.headline, primary_text: d.primary_text, description: d.description ?? "", cta: d.cta, image_path: d.image_path,
          media_type: d.media_type === "video" ? "video" : "image", video_path: d.media_type === "video" ? d.video_path ?? null : null },
      };
      if (campaign) {
        // Keep Meta's processed copy of the same video so relaunching after "still processing" doesn't re-upload it.
        const prev = campaign.creative ?? {};
        if (prev.meta_video_id && row.creative.media_type === "video" && prev.video_path === row.creative.video_path) {
          (row.creative as Record<string, unknown>).meta_video_id = prev.meta_video_id;
        }
        const { data, error } = await admin.from("ad_campaigns").update({ ...row, utm_campaign: campaignUtmTag(row.name, campaign.id), last_error: null })
          .eq("id", campaign.id).select("*").maybeSingle();
        if (error) throw error;
        return json({ campaign: data });
      }
      // Same client_request_id → same row, so a double-click or retry can't create two drafts.
      const { data: existing } = await admin.from("ad_campaigns").select("*")
        .eq("workspace_id", workspaceId).eq("client_request_id", body.client_request_id).maybeSingle();
      if (existing) return json({ campaign: existing });
      const id = crypto.randomUUID();
      const { data, error } = await admin.from("ad_campaigns").insert({
        ...row, id, client_request_id: body.client_request_id, created_by: userId,
        external_campaign_id: `draft-${id}`, utm_campaign: campaignUtmTag(row.name, id),
      }).select("*").maybeSingle();
      if (error) throw error;
      return json({ campaign: data });
    }

    if (body.action === "delete_draft") {
      if (campaign.status !== "draft") return json({ error: "Only unlaunched drafts can be deleted" }, 409);
      await admin.from("ad_campaigns").delete().eq("id", campaign.id).eq("status", "draft");
      return json({ ok: true });
    }

    const { token: t, scopes } = await metaToken(admin, workspaceId);
    if (!scopes.includes("ads_management")) {
      throw new MetaError("Reconnect Meta in Connected Accounts and allow ad management before launching or editing campaigns.", true);
    }

    if (body.action === "launch") {
      if (!["draft", "failed"].includes(campaign.status)) return json({ error: "This campaign has already been launched" }, 409);
      const d = draftFromRow(campaign);
      const problems = validateCampaign(d);
      if (problems.length) return json({ error: problems.join(" ") }, 400);
      if (!campaign.page_id) return json({ error: "Choose the Facebook Page the ad runs as." }, 400);
      if (d.instagram_feed && !campaign.instagram_actor_id) return json({ error: "Instagram placement needs an Instagram account linked to the chosen Page." }, 400);
      if (d.media_type === "video" && !isWorkspaceVideoPath(d.video_path ?? "", campaign.workspace_id)) return json({ error: "Choose a video from this workspace's AI Video Studio" }, 400);
      if (d.image_path && !isWorkspaceMediaPath(d.image_path, campaign.workspace_id)) return json({ error: "Choose an image uploaded to this workspace" }, 400);

      // Claim: only one launch may run at a time for this campaign.
      const stale = new Date(Date.now() - 10 * 60_000).toISOString();
      const { data: claimed } = await admin.from("ad_campaigns").update({ launch_lock_at: new Date().toISOString(), status: "launching", last_error: null })
        .eq("id", campaign.id).in("status", ["draft", "failed"]).or(`launch_lock_at.is.null,launch_lock_at.lt.${stale}`)
        .select("*").maybeSingle();
      if (!claimed) return json({ error: "This campaign is already launching" }, 409);
      campaign = claimed;

      const { data: account } = await admin.from("ad_accounts").select("external_account_id, currency").eq("id", campaign.ad_account_id).maybeSingle();
      const act = `act_${String(account.external_account_id).replace(/^act_/, "")}`;
      const currency = account.currency || campaign.currency;
      const minor = toMinorUnits(d.budget_amount, currency);
      const save = async (patch: Record<string, unknown>) => {
        Object.assign(campaign, patch);
        await admin.from("ad_campaigns").update(patch).eq("id", campaign.id);
      };
      try {
        if (!campaign.external_campaign_id || campaign.external_campaign_id.startsWith("draft-")) {
          const r = await graph(`${act}/campaigns`, {
            name: campaign.name, objective: "OUTCOME_TRAFFIC", status: "PAUSED", special_ad_categories: [],
            bid_strategy: "LOWEST_COST_WITHOUT_CAP",
            ...(d.budget_type === "daily" ? { daily_budget: String(minor) } : { lifetime_budget: String(minor) }),
            access_token: t,
          }, "POST");
          await save({ external_campaign_id: r.id, external_url: `https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${act.slice(4)}&selected_campaign_ids=${r.id}` });
        }
        if (!campaign.external_ad_set_id) {
          const publisher_platforms = [d.facebook_feed && "facebook", d.instagram_feed && "instagram"].filter(Boolean);
          const r = await graph(`${act}/adsets`, {
            name: `${campaign.name} – audience`, campaign_id: campaign.external_campaign_id,
            billing_event: "IMPRESSIONS", optimization_goal: "LINK_CLICKS", destination_type: "WEBSITE",
            targeting: {
              geo_locations: { countries: d.countries }, age_min: d.age_min, age_max: d.age_max,
              publisher_platforms,
              ...(d.facebook_feed ? { facebook_positions: ["feed"] } : {}),
              ...(d.instagram_feed ? { instagram_positions: ["stream"] } : {}),
            },
            start_time: `${d.start_date}T00:00:00`, ...(d.end_date ? { end_time: `${d.end_date}T23:59:00` } : {}),
            status: "PAUSED", access_token: t,
          }, "POST");
          await save({ external_ad_set_id: r.id });
        }
        if (!campaign.external_creative_id) {
          const link = withUtm(d.destination_url, campaign.utm_campaign);
          const identity = { page_id: campaign.page_id, ...(d.instagram_feed ? { instagram_user_id: campaign.instagram_actor_id } : {}) };
          let object_story_spec: Record<string, unknown>;
          if (d.media_type === "video") {
            // Upload once and remember Meta's video ID, so a retry while Meta processes it never re-uploads.
            let metaVideoId: string | undefined = campaign.creative?.meta_video_id;
            if (!metaVideoId) {
              const { data: signed, error: se } = await admin.storage.from(VIDEO_BUCKET).createSignedUrl(d.video_path!, 3600);
              if (se || !signed?.signedUrl) throw new MetaError("The ad video could not be read. Choose it again and retry.");
              const v = await graph(`${act}/advideos`, { file_url: signed.signedUrl, name: `${campaign.name} – video`, access_token: t }, "POST");
              if (!v?.id) throw new MetaError("Meta didn't accept the ad video.");
              metaVideoId = v.id as string;
              await save({ creative: { ...(campaign.creative ?? {}), meta_video_id: metaVideoId } });
            }
            const thumb = await waitForMetaVideo(metaVideoId, t);
            object_story_spec = { ...identity, video_data: {
              video_id: metaVideoId, image_url: thumb, message: d.primary_text, title: d.headline,
              link_description: d.description || undefined, call_to_action: { type: d.cta, value: { link } },
            } };
          } else {
            const { data: file, error: fe } = await admin.storage.from(MEDIA_BUCKET).download(d.image_path!);
            if (fe || !file) throw new MetaError("The ad image could not be read. Re-upload it and try again.");
            const bytes = encodeBase64(new Uint8Array(await file.arrayBuffer()));
            const img = await graph(`${act}/adimages`, { bytes, access_token: t }, "POST");
            const hash = (Object.values(img.images ?? {})[0] as any)?.hash;
            if (!hash) throw new MetaError("Meta didn't accept the ad image.");
            object_story_spec = { ...identity, link_data: {
              link, message: d.primary_text, name: d.headline, description: d.description || undefined,
              image_hash: hash, call_to_action: { type: d.cta, value: { link } },
            } };
          }
          const r = await graph(`${act}/adcreatives`, { name: `${campaign.name} – creative`, object_story_spec, access_token: t }, "POST");
          await save({ external_creative_id: r.id });
        }
        if (!campaign.external_ad_id) {
          const r = await graph(`${act}/ads`, {
            name: `${campaign.name} – ad`, adset_id: campaign.external_ad_set_id,
            creative: { creative_id: campaign.external_creative_id }, status: "PAUSED", access_token: t,
          }, "POST");
          await save({ external_ad_id: r.id });
        }
        // Spend starts only here, after the admin confirmed the review.
        for (const id of [campaign.external_campaign_id, campaign.external_ad_set_id, campaign.external_ad_id]) {
          await graph(id, { status: "ACTIVE", access_token: t }, "POST");
        }
        const now = new Date().toISOString();
        await save({ status: "in_review", effective_status: "IN_PROCESS", approved_by: userId, approved_at: now, launched_at: now, launch_lock_at: null, currency });
        await log(admin, campaign, "success", `Launched "${campaign.name}"`, { approved_by: userId });
        return json({ campaign });
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Launch failed";
        await save({ status: "failed", last_error: msg, launch_lock_at: null });
        await log(admin, campaign, "failed", `Launch of "${campaign.name}" stopped`, { error: msg });
        return json({ error: msg, needs_reconnect: e instanceof MetaError && e.needsReconnect, campaign }, 422);
      }
    }

    if (!campaign.external_campaign_id || campaign.external_campaign_id.startsWith("draft-")) {
      return json({ error: "This campaign hasn't been launched yet" }, 409);
    }

    if (body.action === "set_status") {
      if (body.status === "active" && body.confirm_spend !== true) return json({ error: "Confirm that resuming restarts spending", needs_confirmation: true }, 409);
      await graph(campaign.external_campaign_id, { status: body.status === "active" ? "ACTIVE" : "PAUSED", access_token: t }, "POST");
      const r = await graph(campaign.external_campaign_id, { fields: "status,effective_status", access_token: t });
      const patch = { status: mapStatus(r.status, r.effective_status), effective_status: r.effective_status ?? null };
      await admin.from("ad_campaigns").update(patch).eq("id", campaign.id);
      await log(admin, campaign, "success", `${body.status === "active" ? "Resumed" : "Paused"} "${campaign.name}"`, { by: userId });
      return json({ campaign: { ...campaign, ...patch } });
    }

    if (body.action === "update_budget") {
      const current = Number(campaign.budget_amount);
      if (isBudgetIncrease(current, body.budget_amount) && body.confirm_increase !== true) {
        return json({ error: "Confirm the budget increase", needs_confirmation: true }, 409);
      }
      const minor = String(toMinorUnits(body.budget_amount, campaign.currency));
      await graph(campaign.external_campaign_id, {
        ...(campaign.budget_type === "lifetime" ? { lifetime_budget: minor } : { daily_budget: minor }), access_token: t,
      }, "POST");
      await admin.from("ad_campaigns").update({ budget_amount: body.budget_amount }).eq("id", campaign.id);
      await log(admin, campaign, "success", `Budget for "${campaign.name}" changed from ${current} to ${body.budget_amount} ${campaign.currency}`, { by: userId });
      return json({ campaign: { ...campaign, budget_amount: body.budget_amount } });
    }
    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Request failed";
    console.error("[ads-campaigns]", msg);
    return json({ error: msg, needs_reconnect: e instanceof MetaError && e.needsReconnect }, e instanceof MetaError ? 422 : 500);
  }
});
