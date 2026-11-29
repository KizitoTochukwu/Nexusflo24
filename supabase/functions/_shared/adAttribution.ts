// Records which NexusFlo24 ad campaign brought a lead in, from the lead's tracking parameters.
type Utm = Record<string, unknown> | null | undefined;

export async function recordAdAttribution(admin: any, input: {
  workspaceId: string; leadId: string; name?: string | null; email?: string | null; utm: Utm; landingPage?: string | null;
}) {
  try {
    const u = input.utm ?? {};
    const pick = (k: string) => (typeof u[k] === "string" && (u[k] as string).trim() ? (u[k] as string).trim().slice(0, 200) : null);
    const utm_source = pick("utm_source"), utm_campaign = pick("utm_campaign");
    if (!utm_source && !utm_campaign) return;
    let campaign: any = null;
    if (utm_campaign) {
      const { data } = await admin.from("ad_campaigns").select("id, name, provider")
        .eq("workspace_id", input.workspaceId).eq("utm_campaign", utm_campaign).maybeSingle();
      campaign = data;
    }
    const now = new Date().toISOString();
    await admin.from("ad_lead_attribution").upsert({
      workspace_id: input.workspaceId,
      lead_id: input.leadId,
      lead_name: input.name ?? null,
      lead_email: input.email ?? null,
      provider: campaign?.provider ?? (/facebook|instagram|meta/i.test(utm_source ?? "") ? "meta" : null),
      channel: pick("utm_medium"),
      source: utm_source,
      campaign_id: campaign?.id ?? null,
      campaign_name: campaign?.name ?? utm_campaign,
      creative_name: pick("utm_content"),
      utm_source, utm_campaign,
      utm_medium: pick("utm_medium"), utm_content: pick("utm_content"), utm_term: pick("utm_term"),
      landing_page: input.landingPage ?? null,
      first_touch_at: now, last_touch_at: now,
    }, { onConflict: "lead_id", ignoreDuplicates: true });
  } catch (e) {
    console.error("[ad-attribution]", e instanceof Error ? e.message : e);
  }
}
