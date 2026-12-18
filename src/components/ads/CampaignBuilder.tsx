import { useEffect, useMemo, useRef, useState } from "react";
import { format } from "date-fns";
import { AlertTriangle, Clapperboard, ImagePlus, Loader2, Rocket, ShieldCheck, Sparkles } from "lucide-react";
import { Link } from "@/lib/router-compat";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { useAdAccounts, type AdCampaign } from "@/hooks/useAds";
import { uploadSocialImage, useSocialMediaUrls, useSocialPosts } from "@/hooks/useSocialPosts";
import { useLaunchCampaign, useMetaAdAssets, useSaveCampaignDraft } from "@/hooks/useAdCampaignBuilder";
import { CTA_OPTIONS, maxSpend, validateCampaign, withUtm, campaignUtmTag, type CampaignDraft, type CtaType } from "@/lib/ads/campaignRules";
import { formatMoney } from "@/lib/ads/metrics";
import { useStudioVideos } from "@/hooks/useStudioVideos";
import { AdCopyAssistant } from "@/components/ads/AdCopyAssistant";

const CTA_LABEL: Record<CtaType, string> = {
  LEARN_MORE: "Learn more", BOOK_NOW: "Book now", SIGN_UP: "Sign up", GET_OFFER: "Get offer", CONTACT_US: "Contact us", SHOP_NOW: "Shop now",
};
const COUNTRIES: [string, string][] = [
  ["GB", "United Kingdom"], ["NG", "Nigeria"], ["IE", "Ireland"], ["US", "United States"], ["CA", "Canada"],
  ["GH", "Ghana"], ["KE", "Kenya"], ["ZA", "South Africa"], ["AU", "Australia"], ["DE", "Germany"], ["FR", "France"], ["NL", "Netherlands"],
];
const today = () => format(new Date(), "yyyy-MM-dd");

function fromCampaign(c: AdCampaign | null, defaultAccount: string): CampaignDraft & { page_id: string | null; instagram_actor_id: string | null } {
  return {
    name: c?.name ?? "", ad_account_id: c?.ad_account_id ?? defaultAccount, destination_url: c?.destination_url ?? "",
    headline: c?.creative?.headline ?? "", primary_text: c?.creative?.primary_text ?? "", description: c?.creative?.description ?? "",
    cta: (c?.creative?.cta as CtaType) ?? "LEARN_MORE", image_path: c?.creative?.image_path ?? null,
    media_type: c?.creative?.media_type === "video" ? "video" : "image", video_path: c?.creative?.video_path ?? null,
    countries: c?.targeting?.countries ?? ["GB"], age_min: c?.targeting?.age_min ?? 18, age_max: c?.targeting?.age_max ?? 65,
    facebook_feed: c?.placements?.facebook_feed ?? true, instagram_feed: c?.placements?.instagram_feed ?? true,
    budget_type: c?.budget_type === "lifetime" ? "lifetime" : "daily", budget_amount: c ? Number(c.budget_amount) : 10,
    start_date: c?.start_date && c.start_date >= today() ? c.start_date : today(), end_date: c?.end_date ?? null,
    page_id: c?.page_id ?? null, instagram_actor_id: c?.instagram_actor_id ?? null,
  };
}

export function CampaignBuilder({ open, onOpenChange, workspaceId, campaign }: {
  open: boolean; onOpenChange: (o: boolean) => void; workspaceId: string; campaign: AdCampaign | null;
}) {
  const { data: accounts = [] } = useAdAccounts(workspaceId);
  const metaAccounts = accounts.filter((a) => a.provider === "meta" && !a.is_demo && a.is_enabled);
  const assets = useMetaAdAssets(workspaceId, open);
  const { data: posts = [] } = useSocialPosts(workspaceId);
  const save = useSaveCampaignDraft();
  const launch = useLaunchCampaign();
  const fileRef = useRef<HTMLInputElement>(null);
  const [d, setD] = useState(() => fromCampaign(campaign, ""));
  const [campaignId, setCampaignId] = useState<string | undefined>(campaign?.id);
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [step, setStep] = useState<"edit" | "review">("edit");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const isVideo = d.media_type === "video";
  const videos = useStudioVideos(workspaceId, open && isVideo);
  const chosenVideo = (videos.data ?? []).find((v) => v.path === d.video_path) ?? null;

  useEffect(() => {
    if (!open) return;
    setD(fromCampaign(campaign, metaAccounts[0]?.id ?? ""));
    setCampaignId(campaign?.id); setRequestId(crypto.randomUUID()); setStep("edit"); setAiOpen(false);
  }, [open, campaign?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const pages = assets.data?.pages ?? [];
  useEffect(() => {
    if (!d.page_id && pages[0]) setD((x) => ({ ...x, page_id: pages[0]!.id, instagram_actor_id: pages[0]!.instagram?.id ?? null }));
  }, [pages.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const page = pages.find((p) => p.id === d.page_id) ?? null;
  const account = metaAccounts.find((a) => a.id === d.ad_account_id) ?? null;
  const currency = account?.currency ?? "GBP";
  const set = <K extends keyof typeof d>(k: K, v: (typeof d)[K]) => setD((x) => ({ ...x, [k]: v }));
  const problems = useMemo(() => {
    const p = validateCampaign(d);
    if (!d.page_id) p.push("Choose the Facebook Page the ad runs as.");
    if (d.instagram_feed && !d.instagram_actor_id) p.push("The chosen Page has no linked Instagram account; untick Instagram or link one in Meta.");
    return p;
  }, [d]);
  const postMedia = posts.filter((p) => p.media_urls?.length).slice(0, 12);
  const { data: urls = {} } = useSocialMediaUrls([...(d.image_path ? [d.image_path] : []), ...postMedia.map((p) => p.media_urls[0]!)]);
  const cap = maxSpend(d);
  const trackedPreview = (() => { try { return withUtm(d.destination_url, campaignUtmTag(d.name || "campaign", campaignId ?? requestId)); } catch { return ""; } })();
  const canManage = assets.data?.can_manage_ads !== false;

  async function persist() {
    const r = await save.mutateAsync({ workspaceId, clientRequestId: requestId, campaignId, draft: d });
    setCampaignId(r.campaign.id);
    return r.campaign;
  }
  async function onSaveDraft() {
    try { await persist(); toast.success("Draft saved. Nothing is running or spending."); onOpenChange(false); }
    catch (e) { toast.error((e as Error).message); }
  }
  async function onReview() {
    try { await persist(); setStep("review"); } catch (e) { toast.error((e as Error).message); }
  }
  async function onLaunch() {
    setConfirmOpen(false);
    try { await launch.mutateAsync(campaignId!); onOpenChange(false); }
    catch (e) { toast.error((e as Error).message); setStep("edit"); }
  }
  async function onFile(f?: File) {
    if (!f) return;
    setUploading(true);
    try { set("image_path", await uploadSocialImage(workspaceId, f)); } catch (e) { toast.error((e as Error).message); }
    finally { setUploading(false); }
  }

  const busy = save.isPending || launch.isPending;
  return (
    <>
      <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{step === "review" ? "Review before launch" : campaign ? "Edit campaign draft" : "New website traffic campaign"}</DialogTitle>
            <DialogDescription>
              {step === "review" ? "Check who pays, who sees it and how much it can spend. Nothing runs until you press Launch campaign."
                : "An image or video ad on Facebook and Instagram that sends people to your page. Ad spend is billed by Meta to your own ad account."}
            </DialogDescription>
          </DialogHeader>

          {assets.isError && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              {(assets.error as Error).message} You can still save a draft.
            </div>
          )}
          {!canManage && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              Your Meta connection can read ads but not create them. Reconnect Meta in Connected Accounts and allow ad management to launch.
            </div>
          )}

          {step === "edit" ? (
            <div className="space-y-6">
              <section className="grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2 space-y-1.5"><Label htmlFor="cb-name">Campaign name</Label>
                  <Input id="cb-name" value={d.name} onChange={(e) => set("name", e.target.value)} placeholder="AI Video course – UK – Dec" /></div>
                <div className="space-y-1.5"><Label>Paying ad account</Label>
                  <Select value={d.ad_account_id} onValueChange={(v) => set("ad_account_id", v)}>
                    <SelectTrigger aria-label="Paying ad account"><SelectValue placeholder={metaAccounts.length ? "Choose account" : "No Meta ad account connected"} /></SelectTrigger>
                    <SelectContent className="z-[70]">{metaAccounts.map((a) => <SelectItem key={a.id} value={a.id}>{a.name} · {a.currency}</SelectItem>)}</SelectContent>
                  </Select></div>
                <div className="space-y-1.5"><Label>Runs as (Facebook Page)</Label>
                  <Select value={d.page_id ?? ""} onValueChange={(v) => { const p = pages.find((x) => x.id === v); setD((x) => ({ ...x, page_id: v, instagram_actor_id: p?.instagram?.id ?? null })); }}>
                    <SelectTrigger aria-label="Facebook Page"><SelectValue placeholder={assets.isLoading ? "Loading Pages…" : "Choose Page"} /></SelectTrigger>
                    <SelectContent className="z-[70]">{pages.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}{p.instagram?.username ? ` · @${p.instagram.username}` : ""}</SelectItem>)}</SelectContent>
                  </Select></div>
              </section>

              <section className="space-y-1.5">
                <Label htmlFor="cb-url">Destination page</Label>
                <Input id="cb-url" value={d.destination_url} onChange={(e) => set("destination_url", e.target.value)} placeholder="https://nexusflo24.com/academy/…" />
                <p className="text-xs text-muted-foreground">Your landing page, form or booking page. We add tracking so enquiries from this ad show up in Lead attribution.</p>
                {trackedPreview && <p className="break-all rounded bg-muted px-2 py-1 font-mono text-[11px] text-muted-foreground">{trackedPreview}</p>}
              </section>

              <section className="grid gap-4 sm:grid-cols-[1fr_200px]">
                <div className="space-y-3">
                  {aiOpen ? (
                    <AdCopyAssistant workspaceId={workspaceId} campaignName={d.name} destinationUrl={d.destination_url} onClose={() => setAiOpen(false)}
                      onApply={(v) => { setD((x) => ({ ...x, headline: v.headline, primary_text: v.primary_text, description: v.description })); toast.success("Ad copy added. Edit it as you like."); }} />
                  ) : (
                    <Button type="button" variant="outline" size="sm" onClick={() => setAiOpen(true)}><Sparkles className="mr-2 h-4 w-4 text-accent" />Write with AI</Button>
                  )}
                  {posts.some((p) => p.caption) && (
                    <div className="space-y-1.5"><Label>Start from a social post (optional)</Label>
                      <Select onValueChange={(id) => { const p = posts.find((x) => x.id === id); if (p) setD((x) => ({ ...x, primary_text: p.caption, image_path: p.media_urls?.[0] ?? x.image_path })); }}>
                        <SelectTrigger aria-label="Start from a social post"><SelectValue placeholder="Reuse copy and image" /></SelectTrigger>
                        <SelectContent className="z-[70]">{posts.filter((p) => p.caption).slice(0, 20).map((p) => <SelectItem key={p.id} value={p.id}>{p.caption.slice(0, 60)}</SelectItem>)}</SelectContent>
                      </Select></div>
                  )}
                  <div className="space-y-1.5"><Label htmlFor="cb-text">Main ad text</Label>
                    <Textarea id="cb-text" rows={4} value={d.primary_text} onChange={(e) => set("primary_text", e.target.value)} /></div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5"><Label htmlFor="cb-head">Headline</Label>
                      <Input id="cb-head" value={d.headline} maxLength={255} onChange={(e) => set("headline", e.target.value)} /></div>
                    <div className="space-y-1.5"><Label>Button</Label>
                      <Select value={d.cta} onValueChange={(v) => set("cta", v as CtaType)}>
                        <SelectTrigger aria-label="Button"><SelectValue /></SelectTrigger>
                        <SelectContent className="z-[70]">{CTA_OPTIONS.map((c) => <SelectItem key={c} value={c}>{CTA_LABEL[c]}</SelectItem>)}</SelectContent>
                      </Select></div>
                  </div>
                  <div className="space-y-1.5"><Label htmlFor="cb-desc">Short description (optional)</Label>
                    <Input id="cb-desc" value={d.description ?? ""} maxLength={255} onChange={(e) => set("description", e.target.value)} placeholder="Shown under the headline on some placements" /></div>
                </div>
                <div className="space-y-2">
                  <div role="radiogroup" aria-label="Ad format" className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1 text-xs font-medium">
                    {(["image", "video"] as const).map((m) => (
                      <button key={m} type="button" role="radio" aria-checked={d.media_type === m} onClick={() => set("media_type", m)}
                        className={`rounded-md px-2 py-1.5 ${d.media_type === m ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
                        {m === "image" ? "Image" : "Video"}</button>
                    ))}
                  </div>
                  {!isVideo ? (<>
                  <button type="button" onClick={() => fileRef.current?.click()} className="flex aspect-square w-full items-center justify-center overflow-hidden rounded-lg border border-dashed bg-muted/40 text-xs text-muted-foreground hover:border-primary">
                    {uploading ? <Loader2 className="h-5 w-5 animate-spin" /> : d.image_path && urls[d.image_path] ? <img src={urls[d.image_path]} alt="Ad image" className="h-full w-full object-cover" /> : <span className="flex flex-col items-center gap-1"><ImagePlus className="h-5 w-5" />Upload JPEG or PNG</span>}
                  </button>
                  <input ref={fileRef} type="file" accept="image/jpeg,image/png" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
                  {postMedia.length > 0 && (
                    <div className="grid grid-cols-4 gap-1">{postMedia.slice(0, 8).map((p) => urls[p.media_urls[0]!] && (
                      <button key={p.id} type="button" aria-label="Use this post image" onClick={() => set("image_path", p.media_urls[0]!)} className="aspect-square overflow-hidden rounded border hover:ring-2 hover:ring-primary">
                        <img src={urls[p.media_urls[0]!]} alt="" className="h-full w-full object-cover" /></button>))}</div>
                  )}
                  </>) : (
                    <div className="space-y-2">
                      <div className="flex aspect-square w-full items-center justify-center overflow-hidden rounded-lg border bg-muted/40 text-xs text-muted-foreground">
                        {chosenVideo?.url ? <video src={chosenVideo.url} muted loop autoPlay playsInline className="h-full w-full object-contain" aria-label="Chosen ad video" />
                          : <span className="flex flex-col items-center gap-1 px-2 text-center"><Clapperboard className="h-5 w-5" />{d.video_path ? "Chosen video" : "Pick a clip below"}</span>}
                      </div>
                      {videos.isLoading && <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Loader2 className="h-3 w-3 animate-spin" />Loading your videos…</p>}
                      {videos.isError && <p className="text-xs text-destructive">{(videos.error as Error).message}</p>}
                      {videos.data && videos.data.length === 0 && (
                        <p className="text-xs text-muted-foreground">No videos yet. <Link to={`/dashboard/${workspaceId}/promo-video`} className="font-medium text-primary underline">Create one in AI Video Studio</Link>, then come back.</p>
                      )}
                      {(videos.data?.length ?? 0) > 0 && (
                        <div className="grid max-h-40 grid-cols-3 gap-1 overflow-y-auto">{videos.data!.slice(0, 24).map((v) => v.url && (
                          <button key={v.path} type="button" aria-label={`Use video ${v.product_name ?? v.name}`} aria-pressed={d.video_path === v.path} title={v.product_name ?? "Video clip"}
                            onClick={() => set("video_path", v.path)}
                            className={`aspect-square overflow-hidden rounded border bg-muted ${d.video_path === v.path ? "ring-2 ring-primary" : "hover:ring-2 hover:ring-accent"}`}>
                            <video src={v.url} muted playsInline preload="metadata" className="h-full w-full object-cover" /></button>))}</div>
                      )}
                      <p className="text-[11px] text-muted-foreground">Meta makes the cover image from your video. Vertical clips suit Instagram best.</p>
                    </div>
                  )}
                </div>
              </section>

              <section className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5"><Label>Countries</Label>
                  <div className="flex flex-wrap gap-1.5">{COUNTRIES.map(([code, label]) => {
                    const on = d.countries.includes(code);
                    return <button key={code} type="button" aria-pressed={on} onClick={() => set("countries", on ? d.countries.filter((c) => c !== code) : [...d.countries, code])}
                      className={`rounded-full border px-2.5 py-1 text-xs ${on ? "border-primary bg-primary text-primary-foreground" : "hover:border-primary"}`}>{label}</button>;
                  })}</div></div>
                <div className="space-y-3">
                  <div className="flex items-end gap-2">
                    <div className="space-y-1.5"><Label htmlFor="cb-amin">Age from</Label><Input id="cb-amin" type="number" min={18} max={65} className="w-20" value={d.age_min} onChange={(e) => set("age_min", Number(e.target.value))} /></div>
                    <div className="space-y-1.5"><Label htmlFor="cb-amax">to</Label><Input id="cb-amax" type="number" min={18} max={65} className="w-20" value={d.age_max} onChange={(e) => set("age_max", Number(e.target.value))} /></div>
                    <span className="pb-2 text-xs text-muted-foreground">65 means 65+</span>
                  </div>
                  <div className="space-y-1.5"><Label>Where it shows</Label>
                    <div className="flex gap-4 text-sm">
                      <label className="flex items-center gap-2"><Checkbox checked={d.facebook_feed} onCheckedChange={(v) => set("facebook_feed", !!v)} />Facebook feed</label>
                      <label className="flex items-center gap-2"><Checkbox checked={d.instagram_feed} onCheckedChange={(v) => set("instagram_feed", !!v)} />Instagram feed</label>
                    </div></div>
                </div>
              </section>

              <section className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-2"><Label>Budget type</Label>
                  <RadioGroup value={d.budget_type} onValueChange={(v) => set("budget_type", v as "daily" | "lifetime")} className="gap-2">
                    <label className="flex items-start gap-2 text-sm"><RadioGroupItem value="daily" className="mt-0.5" /><span><b>Daily budget</b> — Meta spends up to about this much each day it runs.</span></label>
                    <label className="flex items-start gap-2 text-sm"><RadioGroupItem value="lifetime" className="mt-0.5" /><span><b>Lifetime budget</b> — the total for the whole campaign; needs an end date.</span></label>
                  </RadioGroup></div>
                <div className="space-y-3">
                  <div className="space-y-1.5"><Label htmlFor="cb-budget">Amount ({currency})</Label>
                    <Input id="cb-budget" type="number" min={1} step="0.01" value={d.budget_amount} onChange={(e) => set("budget_amount", Number(e.target.value))} /></div>
                  <div className="flex gap-2">
                    <div className="space-y-1.5"><Label htmlFor="cb-start">Start</Label><Input id="cb-start" type="date" min={today()} value={d.start_date} onChange={(e) => set("start_date", e.target.value)} /></div>
                    <div className="space-y-1.5"><Label htmlFor="cb-end">End (optional)</Label><Input id="cb-end" type="date" min={d.start_date} value={d.end_date ?? ""} onChange={(e) => set("end_date", e.target.value || null)} /></div>
                  </div>
                </div>
              </section>

              {problems.length > 0 && (
                <ul className="space-y-1 rounded-lg border border-amber-200 bg-amber-50/60 p-3 text-xs text-amber-900">
                  {problems.map((p) => <li key={p} className="flex gap-1.5"><AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />{p}</li>)}
                </ul>
              )}
            </div>
          ) : (
            <dl className="grid gap-x-6 gap-y-3 rounded-xl border p-4 text-sm sm:grid-cols-2">
              {([
                ["Runs as", `${page?.name ?? "—"}${d.instagram_feed && page?.instagram?.username ? ` · @${page.instagram.username}` : ""}`],
                ["Paying ad account", `${account?.name ?? "—"} (billed by Meta)`],
                ["Currency", currency],
                ["Audience", `${d.countries.map((c) => COUNTRIES.find(([k]) => k === c)?.[1] ?? c).join(", ")} · ages ${d.age_min}–${d.age_max === 65 ? "65+" : d.age_max}`],
                ["Placements", [d.facebook_feed && "Facebook feed", d.instagram_feed && "Instagram feed"].filter(Boolean).join(" + ")],
                ["Destination", trackedPreview],
                ["Creative", `${isVideo ? "Video" : "Image"} ad · ${d.headline} · button "${CTA_LABEL[d.cta]}"`],
                ["Budget", `${formatMoney(d.budget_amount, currency)} ${d.budget_type === "daily" ? "per day (daily budget)" : "in total (lifetime budget)"}`],
                ["Dates", `${format(new Date(d.start_date), "d MMM yyyy")} → ${d.end_date ? format(new Date(d.end_date), "d MMM yyyy") : "no end date (runs until you pause it)"}`],
                ["Most it can spend", cap != null ? formatMoney(cap, currency) : "No limit set: daily budget with no end date"],
              ] as [string, string][]).map(([k, v]) => (
                <div key={k} className={k === "Destination" ? "sm:col-span-2" : ""}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="break-words font-medium">{v}</dd></div>
              ))}
            </dl>
          )}

          <DialogFooter className="gap-2 sm:justify-between">
            {step === "review" ? <Button variant="ghost" onClick={() => setStep("edit")} disabled={busy}>Back to edit</Button> : <span />}
            <div className="flex gap-2">
              {step === "edit" && <Button variant="outline" onClick={onSaveDraft} disabled={busy}>{save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save draft</Button>}
              {step === "edit"
                ? <Button onClick={onReview} disabled={busy || problems.length > 0 || !canManage}><ShieldCheck className="mr-2 h-4 w-4" />Review spend</Button>
                : <Button onClick={() => setConfirmOpen(true)} disabled={busy}>{launch.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Rocket className="mr-2 h-4 w-4" />}Launch campaign</Button>}
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent className="z-[70]">
          <AlertDialogHeader>
            <AlertDialogTitle>Start spending on this campaign?</AlertDialogTitle>
            <AlertDialogDescription>
              Meta will charge <b>{account?.name}</b> up to {formatMoney(d.budget_amount, currency)} {d.budget_type === "daily" ? "per day" : "in total"}
              {cap != null && d.budget_type === "daily" ? ` (at most ${formatMoney(cap, currency)} by the end date)` : ""}. Your approval is recorded. You can pause it at any time.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={onLaunch}>Yes, launch campaign</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
