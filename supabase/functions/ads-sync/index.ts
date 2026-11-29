// Pulls campaigns and daily results from each connected Meta ad account.
// Called by a workspace member ("Sync now") or by the scheduled job (cron auth) for every workspace.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3.23.8";
import { authenticateCronRequest } from "../_shared/cron-auth.ts";
import { graph, mapStatus, MetaError, metaToken } from "../_shared/metaAds.ts";

const Body = z.object({ workspace_id: z.string().uuid().optional(), provider: z.string().optional(), source: z.string().optional() });
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const ZERO = new Set(["JPY", "KRW", "CLP", "VND", "ISK", "HUF", "TWD", "COP", "IDR", "PYG", "UGX"]);
const fromMinor = (v: unknown, cur: string) => (v == null ? null : Number(v) / (ZERO.has(cur) ? 1 : 100));
const LEAD_ACTIONS = new Set(["lead", "offsite_conversion.fb_pixel_lead", "onsite_conversion.lead_grouped"]);

async function pages(path: string, params: Record<string, unknown>, cap = 10) {
  const out: any[] = [];
  let after: string | undefined;
  for (let i = 0; i < cap; i++) {
    const r = await graph(path, { ...params, limit: "100", ...(after ? { after } : {}) });
    out.push(...(r.data ?? []));
    after = r.paging?.cursors?.after;
    if (!r.paging?.next || !after) break;
  }
  return out;
}

async function syncWorkspace(admin: any, workspaceId: string) {
  const { token, connectionId } = await metaToken(admin, workspaceId);
  const { data: accounts } = await admin.from("ad_accounts").select("id, external_account_id, currency")
    .eq("workspace_id", workspaceId).eq("provider", "meta").eq("is_enabled", true).eq("is_demo", false);
  let records = 0;
  const until = new Date().toISOString().slice(0, 10);
  const since = new Date(Date.now() - 29 * 86_400_000).toISOString().slice(0, 10);
  for (const a of accounts ?? []) {
    const act = `act_${String(a.external_account_id).replace(/^act_/, "")}`;
    const acc = await graph(act, { fields: "currency", access_token: token });
    const currency = acc.currency || a.currency;
    const camps = await pages(`${act}/campaigns`, {
      fields: "id,name,objective,status,effective_status,daily_budget,lifetime_budget,start_time,stop_time",
      access_token: token,
    });
    const idMap = new Map<string, string>();
    for (const c of camps) {
      if (["DELETED", "ARCHIVED"].includes(c.effective_status) && !c.daily_budget && !c.lifetime_budget) continue;
      const row = {
        workspace_id: workspaceId, ad_account_id: a.id, provider: "meta", external_campaign_id: c.id,
        name: c.name, status: mapStatus(c.status, c.effective_status), effective_status: c.effective_status ?? null,
        objective: c.objective ?? null, currency,
        budget_type: c.lifetime_budget ? "lifetime" : "daily",
        budget_amount: fromMinor(c.daily_budget ?? c.lifetime_budget, currency) ?? 0,
        start_date: c.start_time ? String(c.start_time).slice(0, 10) : null,
        end_date: c.stop_time ? String(c.stop_time).slice(0, 10) : null,
        external_url: `https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${act.slice(4)}&selected_campaign_ids=${c.id}`,
        is_demo: false, last_synced_at: new Date().toISOString(),
      };
      const { data } = await admin.from("ad_campaigns").upsert(row, { onConflict: "workspace_id,provider,external_campaign_id" })
        .select("id").maybeSingle();
      if (data?.id) idMap.set(c.id, data.id);
      records++;
    }
    // Review feedback for NexusFlo24-built ads.
    const { data: built } = await admin.from("ad_campaigns").select("id, external_ad_id")
      .eq("workspace_id", workspaceId).eq("ad_account_id", a.id).not("external_ad_id", "is", null);
    for (const b of built ?? []) {
      try {
        const ad = await graph(b.external_ad_id, { fields: "effective_status,ad_review_feedback", access_token: token });
        const fb = ad.ad_review_feedback?.global ? Object.values(ad.ad_review_feedback.global).join(" ") : null;
        const patch: Record<string, unknown> = { review_feedback: fb };
        if (["DISAPPROVED", "WITH_ISSUES"].includes(ad.effective_status)) patch.status = "needs_attention";
        else if (ad.effective_status === "PENDING_REVIEW" || ad.effective_status === "IN_PROCESS") patch.status = "in_review";
        await admin.from("ad_campaigns").update(patch).eq("id", b.id);
      } catch { /* keep the campaign-level status */ }
    }
    const insights = await pages(`${act}/insights`, {
      level: "campaign", time_increment: "1", time_range: { since, until },
      fields: "campaign_id,spend,impressions,inline_link_clicks,actions,date_start", access_token: token,
    }, 20);
    const rows = insights.filter((r) => idMap.has(r.campaign_id)).map((r) => ({
      workspace_id: workspaceId, campaign_id: idMap.get(r.campaign_id), ad_account_id: a.id, provider: "meta",
      date: r.date_start, spend: Number(r.spend ?? 0), impressions: Number(r.impressions ?? 0),
      clicks: Number(r.inline_link_clicks ?? 0),
      leads: (r.actions ?? []).filter((x: any) => LEAD_ACTIONS.has(x.action_type)).reduce((s: number, x: any) => Math.max(s, Number(x.value)), 0),
      is_demo: false,
    }));
    for (let i = 0; i < rows.length; i += 200) {
      await admin.from("ad_metrics_daily").upsert(rows.slice(i, i + 200), { onConflict: "campaign_id,date" });
    }
    records += rows.length;
    await admin.from("ad_accounts").update({ last_sync_at: new Date().toISOString(), currency }).eq("id", a.id);
  }
  const now = new Date().toISOString();
  await admin.from("ad_connections").update({ last_sync_at: now, status: "connected", last_error: null }).eq("id", connectionId);
  await admin.from("ad_sync_logs").insert({
    workspace_id: workspaceId, connection_id: connectionId, provider: "meta", status: "success",
    records_synced: records, message: `Synced ${records} campaign and daily result records`, finished_at: now,
  });
  return records;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const parsed = Body.safeParse(await req.clone().json().catch(() => ({})));
  if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);

  if (parsed.data.source === "cron") {
    const denied = authenticateCronRequest(req);
    if (denied) return denied;
    const { data: conns } = await admin.from("ad_connections").select("workspace_id")
      .eq("provider", "meta").eq("is_demo", false).not("credentials_encrypted", "is", null).limit(200);
    let ok = 0, failed = 0;
    for (const c of conns ?? []) {
      try { await syncWorkspace(admin, c.workspace_id); ok++; }
      catch (e) {
        failed++;
        const msg = e instanceof Error ? e.message : "Sync failed";
        await admin.from("ad_connections").update({ last_error: msg, ...(e instanceof MetaError && e.needsReconnect ? { status: "needs_attention" } : {}) })
          .eq("workspace_id", c.workspace_id).eq("provider", "meta");
      }
    }
    return json({ ok, failed });
  }

  const auth = req.headers.get("authorization") ?? "";
  const token = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7) : "";
  if (!token || !parsed.data.workspace_id) return json({ error: "Sign in required" }, 401);
  const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
  const { data: claims } = await userClient.auth.getClaims(token);
  const userId = claims?.claims?.sub;
  if (!userId) return json({ error: "Invalid session" }, 401);
  const { data: member } = await admin.rpc("is_workspace_member", { _user_id: userId, _workspace_id: parsed.data.workspace_id });
  if (member !== true) return json({ error: "Not a member of this workspace" }, 403);
  if (parsed.data.provider && parsed.data.provider !== "meta") return json({ ok: false, message: "Only Meta syncing is available so far." });
  try {
    const records = await syncWorkspace(admin, parsed.data.workspace_id);
    return json({ ok: true, records, message: `Synced ${records} records from Meta` });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Sync failed";
    await admin.from("ad_connections").update({ last_error: msg }).eq("workspace_id", parsed.data.workspace_id).eq("provider", "meta");
    await admin.from("ad_sync_logs").insert({ workspace_id: parsed.data.workspace_id, provider: "meta", status: "failed", message: msg, finished_at: new Date().toISOString() });
    return json({ error: msg, needs_reconnect: e instanceof MetaError && e.needsReconnect }, 422);
  }
});
