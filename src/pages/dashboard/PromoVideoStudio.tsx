import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useWorkspaceId } from "@/hooks/useWorkspaceId";
import { useWorkspaceRole } from "@/hooks/useWorkspaceRole";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel } from "@/components/ui/alert-dialog";
import { Clapperboard, Download, ImagePlus, Loader2, Monitor, RotateCw, Smartphone, Square, Trash2, Sparkles, Check, Play, Wand2, Music, VolumeX } from "lucide-react";
import { STYLE_PRESETS, hasPreset, togglePreset } from "@/lib/video/stylePresets";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { prepareVideoImage } from "@/lib/video/prepareVideoImage";
import { canGenerateVideo, estimatedVideoProgress } from "@/lib/video/videoJob";

const RATE = { "480p": 0.4112, "720p": 0.9248 } as const;
const MAX_BYTES = 15 * 1024 * 1024;
type Item = { name: string; created_at: string; url: string | null; product_name?: string | undefined; duration?: number | undefined; mode?: "promo" | "animate" | undefined; description?: string | undefined; aspect_ratio?: string | undefined; resolution?: string | undefined; generate_audio?: boolean | undefined };
const ratioClass = (r?: string) => r === "16:9" ? "aspect-video" : r === "1:1" ? "aspect-square" : "aspect-[9/16]";
type ActiveJob = { video_id: string; started_at: number };
type VideoReply = { items?: Item[] | undefined; active_job?: { video_id: string | null; started_at: number } | null; video_id?: string | undefined; started_at?: number | undefined; status?: string | undefined; progress?: number | undefined; url?: string | undefined; error?: string | undefined };
const RATIOS = [
  { value: "9:16", label: "Vertical 9:16", hint: "Reels, TikTok, Shorts", Icon: Smartphone, box: "h-7 w-4" },
  { value: "1:1", label: "Square 1:1", hint: "Feed posts", Icon: Square, box: "h-5 w-5" },
  { value: "16:9", label: "Wide 16:9", hint: "YouTube, websites", Icon: Monitor, box: "h-4 w-7" },
] as const;
const message = (e: unknown) => e instanceof Error ? e.message : "Something went wrong. Please try again.";

async function call(body: Record<string, unknown>): Promise<VideoReply> {
  const { data, error } = await supabase.functions.invoke("generate-promo-video", { body });
  if (error) {
    let msg = error.message;
    if ("context" in error && error.context instanceof Response) {
      try { msg = (await error.context.json()).error ?? msg; } catch { /* retain request error */ }
    }
    throw new Error(msg);
  }
  return data;
}

export default function PromoVideoStudio() {
  const workspaceId = useWorkspaceId();
  const { role, isAdmin } = useWorkspaceRole();
  const [mode, setMode] = useState<"promo" | "animate">("promo");
  const [image, setImage] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [duration, setDuration] = useState<5 | 10>(5);
  const [resolution, setResolution] = useState<"480p" | "720p">("720p");
  const [aspect, setAspect] = useState<"16:9" | "9:16" | "1:1">("9:16");
  const [audio, setAudio] = useState(true);
  const [creating, setCreating] = useState(false);
  const [activeJob, setActiveJob] = useState<ActiveJob | null>(null);
  const [untracked, setUntracked] = useState(false);
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<{ url: string; name: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [imageNote, setImageNote] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [deleteItem, setDeleteItem] = useState<Item | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [loadedDurations, setLoadedDurations] = useState<Record<string, number>>({});
  const [playItem, setPlayItem] = useState<Item | null>(null);
  const formRef = useRef<HTMLDivElement>(null);
  const submitGuard = useRef(false);
  const busy = creating || Boolean(activeJob) || untracked;

  const loadList = useCallback(async (recover = false) => {
    if (!workspaceId || !isAdmin) return;
    try {
      const response = await call({ action: "list", workspace_id: workspaceId });
      setItems(response.items ?? []); setListError(null);
      if (recover) {
        setUntracked(Boolean(response.active_job && !response.active_job.video_id));
        if (response.active_job?.video_id) {
          setActiveJob({ video_id: response.active_job.video_id, started_at: response.active_job.started_at });
          setPaused(false); setError(null);
        }
      }
    } catch (e) { setListError(message(e)); }
    finally { setLoadingList(false); }
  }, [workspaceId, isAdmin]);

  useEffect(() => {
    setActiveJob(null); setResult(null); setItems([]); setUntracked(false); setLoadingList(true);
    void loadList(true);
  }, [loadList]);

  useEffect(() => {
    if (!activeJob || !workspaceId || paused) return;
    let cancelled = false;
    let timeout: number | undefined;
    const check = async () => {
      try {
        const s = await call({ action: "status", workspace_id: workspaceId, video_id: activeJob.video_id });
        if (cancelled) return;
        if (s.status === "completed" && s.url) {
          setResult({ url: s.url, name: `${activeJob.video_id}.mp4` }); setProgress(100);
          setActiveJob(null); setError(null); void loadList(); return;
        }
        if (s.status === "failed") { setError(s.error ?? "Video generation failed."); setActiveJob(null); return; }
        timeout = window.setTimeout(check, 8000);
      } catch (e) {
        if (!cancelled) { setError(message(e)); setPaused(true); }
      }
    };
    void check();
    return () => { cancelled = true; window.clearTimeout(timeout); };
  }, [activeJob, workspaceId, paused, loadList]);

  useEffect(() => {
    if (!activeJob) return;
    const tick = () => setProgress(estimatedVideoProgress(Date.now() - activeJob.started_at));
    tick();
    const interval = window.setInterval(tick, 1000);
    return () => window.clearInterval(interval);
  }, [activeJob]);

  const onFile = async (f?: File) => {
    if (!f) return;
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)) { toast.error("Use a PNG, JPG or WebP photo."); return; }
    if (f.size > MAX_BYTES) { toast.error("Photo must be under 15 MB."); return; }
    setPreparing(true); setError(null);
    try { const prepared = await prepareVideoImage(f); setImage(prepared.dataUrl); setImageNote(prepared.note); }
    catch (e) { toast.error(message(e)); }
    finally { setPreparing(false); }
  };

  const generate = async () => {
    if (submitGuard.current || busy || !workspaceId || !isAdmin || !canGenerateVideo(image, mode, name, desc)) return;
    submitGuard.current = true;
    setCreating(true); setError(null); setResult(null); setProgress(2);
    try {
      const job = await call({ action: "create", mode, workspace_id: workspaceId, image, product_name: name, description: desc, duration, resolution, aspect_ratio: aspect, generate_audio: audio });
      if (!job.video_id) throw new Error("The video could not be tracked. Refresh the studio before trying again.");
      setActiveJob({ video_id: job.video_id, started_at: job.started_at ?? Date.now() }); setPaused(false);
    } catch (e) { setError(message(e)); await loadList(true); }
    finally { setCreating(false); submitGuard.current = false; }
  };

  const download = async (filename: string) => {
    if (downloading) return;
    setDownloading(filename);
    try {
      // Refresh signed links before download, including videos left open for more than an hour.
      const reply = await call({ action: "list", workspace_id: workspaceId });
      const item = reply.items?.find((it) => it.name === filename);
      if (!item?.url) throw new Error("This video is unavailable. Refresh your videos and try again.");
      const response = await fetch(item.url);
      if (!response.ok) throw new Error("Could not download the video. Please try again.");
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a"); link.href = url; link.download = filename;
      document.body.appendChild(link); link.click(); link.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) { toast.error(message(e)); }
    finally { setDownloading(null); }
  };

  const removeVideo = async () => {
    if (!deleteItem || deleting) return;
    setDeleting(true);
    try {
      await call({ action: "delete", workspace_id: workspaceId, name: deleteItem.name });
      if (result?.name === deleteItem.name) setResult(null);
      setDeleteItem(null); await loadList(); toast.success("Video deleted.");
    } catch (e) { toast.error(message(e)); }
    finally { setDeleting(false); }
  };

  const remix = (it: Item) => {
    if (busy) { toast.error("Wait for the current video to finish before remixing."); return; }
    const m = it.mode ?? "promo";
    setMode(m);
    setName(m === "promo" ? (it.product_name ?? "") : "");
    setDesc(it.description ?? "");
    if (it.duration === 5 || it.duration === 10) setDuration(it.duration);
    if (it.resolution === "480p" || it.resolution === "720p") setResolution(it.resolution);
    if (it.aspect_ratio === "16:9" || it.aspect_ratio === "9:16" || it.aspect_ratio === "1:1") setAspect(it.aspect_ratio);
    if (typeof it.generate_audio === "boolean") setAudio(it.generate_audio);
    setPlayItem(null); setResult(null); setError(null);
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    toast.success(image ? "Settings loaded. Adjust and generate a new version." : "Settings loaded. Upload a photo to create a new version.");
  };
  const badges = (it: Item) => [
    it.mode === "animate" ? "Animated" : it.mode === "promo" ? "Promo" : null,
    it.aspect_ratio && it.aspect_ratio !== "adaptive" ? it.aspect_ratio : it.aspect_ratio === "adaptive" ? "Image shape" : null,
    (it.duration ?? loadedDurations[it.name]) ? `${it.duration ?? loadedDurations[it.name]} sec` : null,
    it.resolution ?? null,
  ].filter(Boolean) as string[];

  if (role && !isAdmin) return <div className="p-4 md:p-8"><Card><CardHeader><CardTitle>AI Video Studio</CardTitle><CardDescription>Only workspace owners and admins can create AI videos. Ask your workspace admin for access.</CardDescription></CardHeader></Card></div>;

  return (
    <div className="space-y-6 p-4 md:p-8">
      <div><h1 className="flex items-center gap-2 text-2xl font-bold text-foreground"><Clapperboard className="h-6 w-6 text-primary" /> AI Video Studio</h1><p className="text-muted-foreground">Turn your images into short video clips, or make a product promo video.</p></div>
      <div ref={formRef} className="grid scroll-mt-20 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>{mode === "promo" ? "Your product" : "Your image"}</CardTitle><CardDescription>Clear, well-lit photos work best.</CardDescription></CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-2"><Button type="button" disabled={busy} variant={mode === "animate" ? "default" : "outline"} onClick={() => setMode("animate")}>Animate image</Button><Button type="button" disabled={busy} variant={mode === "promo" ? "default" : "outline"} onClick={() => setMode("promo")}>Product promo</Button></div>
            <label className="flex h-48 cursor-pointer items-center justify-center overflow-hidden rounded-lg border-2 border-dashed border-border bg-muted/40 hover:border-primary">
              {image ? <img src={image} alt="Product" className="h-full object-contain" /> : <span className="flex flex-col items-center gap-2 text-sm text-muted-foreground"><ImagePlus className="h-8 w-8" />{mode === "promo" ? "Upload product photo" : "Upload an image"}</span>}
              <input type="file" aria-label="Upload image" disabled={busy || preparing} accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
            {image && !preparing && <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => { setImage(null); setImageNote(null); }}><ImagePlus className="mr-2 h-4 w-4" /> Replace photo</Button>}
            {preparing && <p className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-3 w-3 animate-spin" /> Preparing your photo…</p>}
            {imageNote && !preparing && <p className="rounded-md border border-border bg-muted/40 p-2 text-xs text-muted-foreground">{imageNote}</p>}
            {mode === "promo" && <div className="space-y-2"><Label htmlFor="video-product">Product name <span className="text-destructive">*</span></Label><Input id="video-product" required disabled={busy} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="e.g. Glow Vitamin C Serum" /></div>}
            <div className="space-y-2"><Label htmlFor="video-description">{mode === "promo" ? <>Short description <span className="text-destructive">*</span></> : "How should it move? (optional)"}</Label><Textarea id="video-description" required={mode === "promo"} disabled={busy} value={desc} aria-invalid={mode === "promo" && desc.length > 0 && desc.trim().length < 5} aria-describedby={mode === "promo" && desc.length > 0 && desc.trim().length < 5 ? "description-error" : undefined} maxLength={1000} rows={3} onChange={(e) => setDesc(e.target.value)} placeholder="What it is, the mood, and where it's shown — e.g. on a marble bathroom shelf with morning sunlight" />{mode === "promo" && desc.length > 0 && desc.trim().length < 5 && <p id="description-error" className="text-xs text-destructive">Add at least 5 characters.</p>}</div>
            <div className="space-y-2"><Label>Shape</Label>{mode === "promo" ? <div role="radiogroup" aria-label="Video shape" className="grid grid-cols-3 gap-2">{RATIOS.map((r) => { const on = aspect === r.value; return <button key={r.value} type="button" role="radio" aria-checked={on} disabled={busy} onClick={() => setAspect(r.value)} className={cn("relative flex flex-col items-center gap-2 rounded-lg border p-3 text-center transition-colors disabled:opacity-50", on ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-border hover:border-accent")}>{on && <Check className="absolute right-1.5 top-1.5 h-3.5 w-3.5 text-accent" />}<span className="flex h-8 items-center"><span className={cn("rounded-sm border-2", r.box, on ? "border-primary" : "border-muted-foreground/50")} /></span><span className="text-xs font-semibold text-foreground">{r.label}</span><span className="flex items-center gap-1 text-[11px] text-muted-foreground"><r.Icon className="h-3 w-3" />{r.hint}</span></button>; })}</div> : <p className="rounded-md border border-border bg-muted/40 p-2 text-xs text-muted-foreground">The shape automatically matches your image.</p>}</div>
            <div className="space-y-2"><Label className="flex items-center gap-1.5"><Sparkles className="h-3.5 w-3.5 text-accent" /> Cinematic style</Label><div className="flex flex-wrap gap-2">{STYLE_PRESETS.map((p) => { const on = hasPreset(desc, p.cue); return <button key={p.id} type="button" aria-pressed={on} disabled={busy} title={p.cue} onClick={() => setDesc((d) => togglePreset(d, p.cue))} className={cn("rounded-full border px-3 py-1 text-xs font-medium transition-colors disabled:opacity-50", on ? "border-primary bg-primary text-primary-foreground" : "border-border text-foreground hover:border-accent")}>{p.label}</button>; })}</div><p className="text-xs text-muted-foreground">Tap a style to add it to your description; tap again to remove it.</p></div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2"><Label>Length</Label><Select disabled={busy} value={String(duration)} onValueChange={(v) => setDuration(v === "10" ? 10 : 5)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="5">5 sec</SelectItem><SelectItem value="10">10 sec</SelectItem></SelectContent></Select></div>
              <div className="space-y-2"><Label>Quality</Label><Select disabled={busy} value={resolution} onValueChange={(v) => setResolution(v === "480p" ? "480p" : "720p")}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="480p">480p</SelectItem><SelectItem value="720p">720p</SelectItem></SelectContent></Select></div>
              
            </div>
            <div className="flex items-center justify-between"><Label htmlFor="video-audio">Background music</Label><Switch id="video-audio" disabled={busy} checked={audio} onCheckedChange={setAudio} /></div>
            <p className="text-xs text-muted-foreground">Estimated AI service cost: about {(RATE[resolution] * duration).toFixed(1)} credits.</p>
            <Button className="w-full" onClick={generate} disabled={busy || preparing || loadingList || Boolean(listError) || !isAdmin || !workspaceId || !canGenerateVideo(image, mode, name, desc)}>{busy ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Creating video…</> : mode === "promo" ? "Generate promo video" : "Create video clip"}</Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Preview</CardTitle><CardDescription>Videos usually take 3–5 minutes; busy periods can take longer.</CardDescription></CardHeader>
          <CardContent className="space-y-4">
            {busy && <div className="space-y-2"><Progress value={progress} /><p className="text-sm text-muted-foreground">{untracked ? "A video request is pending. Check again shortly before starting another." : paused ? "Tracking paused. Your video may still be generating." : progress >= 90 ? "Still rendering — waiting for the finished video." : activeJob ? "Generating your video…" : "Starting your video…"}</p>{activeJob && <p className="text-xs text-muted-foreground">Estimated progress · {Math.floor(Math.max(0, Date.now() - activeJob.started_at) / 60_000)} min elapsed</p>}</div>}
            {error && <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
            {(paused || untracked) && <Button variant="outline" onClick={() => { setPaused(false); setError(null); void loadList(true); }}><RotateCw className="mr-2 h-4 w-4" /> Resume tracking</Button>}
            {result && <><video src={result.url} controls autoPlay loop className="w-full rounded-lg bg-muted" /><Button variant="outline" disabled={Boolean(downloading)} onClick={() => download(result.name)}><Download className="mr-2 h-4 w-4" /> Download MP4</Button></>}
            {!busy && !result && !error && <p className="py-16 text-center text-sm text-muted-foreground">Your video will appear here.</p>}
          </CardContent>
        </Card>
      </div>
      <section className="space-y-4">
        <h2 className="text-xl font-semibold text-foreground">Your videos</h2>
        {listError && <div className="flex flex-wrap items-center gap-3"><p role="alert" className="text-sm text-destructive">{listError}</p><Button variant="outline" size="sm" onClick={() => loadList(true)}><RotateCw className="mr-2 h-4 w-4" /> Retry</Button></div>}
        {loadingList ? <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /> : !listError && items.length === 0 ? <p className="text-sm text-muted-foreground">No videos yet.</p> : <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{items.map((it) => { const tags = badges(it); return <Card key={it.name} className="group min-w-0 overflow-hidden transition-shadow hover:shadow-md">
          <button type="button" aria-label={`Play ${it.product_name ?? "video"}`} onClick={() => setPlayItem(it)} disabled={!it.url} className="relative block w-full bg-muted">
            <video src={it.url ?? undefined} muted playsInline preload="metadata" onLoadedMetadata={(e) => { const seconds = e.currentTarget.duration; if (Number.isFinite(seconds)) setLoadedDurations((prev) => ({ ...prev, [it.name]: Math.round(seconds) })); }} className="aspect-[9/16] w-full object-contain" />
            <span className="absolute inset-0 flex items-center justify-center bg-primary/0 transition-colors group-hover:bg-primary/30"><span className="flex h-12 w-12 items-center justify-center rounded-full bg-background/90 text-primary shadow-lg"><Play className="ml-0.5 h-5 w-5" /></span></span>
            {typeof it.generate_audio === "boolean" && <span className="absolute right-2 top-2 rounded-full bg-background/90 p-1 text-muted-foreground" title={it.generate_audio ? "With music" : "No music"}>{it.generate_audio ? <Music className="h-3 w-3" /> : <VolumeX className="h-3 w-3" />}</span>}
          </button>
          <CardContent className="space-y-2 p-3"><p className="truncate text-sm font-medium" title={it.product_name ?? "Video clip"}>{it.product_name ?? "Video clip"}</p>
            {tags.length > 0 && <div className="flex flex-wrap gap-1">{tags.map((t) => <Badge key={t} variant="secondary" className="px-1.5 py-0 text-[10px] font-medium">{t}</Badge>)}</div>}
            {it.description && <p className="line-clamp-2 text-xs text-muted-foreground" title={it.description}>{it.description}</p>}
            <p className="text-[11px] text-muted-foreground">{new Date(it.created_at).toLocaleString()}</p>
            <div className="flex items-center gap-1"><Button size="sm" variant="outline" className="min-w-0 flex-1" disabled={Boolean(downloading) || !it.url} onClick={() => download(it.name)}><Download className="mr-1 h-4 w-4 shrink-0" /> MP4</Button><Button size="sm" variant="outline" disabled={busy} onClick={() => remix(it)} title="Reuse these settings"><Wand2 className="mr-1 h-4 w-4 text-accent" /> Remix</Button><Button size="icon" variant="ghost" aria-label={`Delete ${it.product_name ?? "video"}`} title="Delete video" onClick={() => setDeleteItem(it)}><Trash2 className="h-4 w-4 text-destructive" /></Button></div></CardContent>
        </Card>; })}</div>}
      </section>
      <Dialog open={Boolean(playItem)} onOpenChange={(open) => { if (!open) setPlayItem(null); }}>
        <DialogContent className="max-h-[92vh] max-w-4xl overflow-y-auto">
          {playItem && <><DialogHeader><DialogTitle>{playItem.product_name ?? "Video clip"}</DialogTitle><DialogDescription>Created {new Date(playItem.created_at).toLocaleString()}</DialogDescription></DialogHeader>
          <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_260px]">
            <div className="flex items-center justify-center rounded-lg bg-primary p-2"><video key={playItem.name} src={playItem.url ?? undefined} controls autoPlay loop playsInline className={cn("max-h-[70vh] w-auto max-w-full rounded-md", ratioClass(playItem.aspect_ratio))} /></div>
            <div className="space-y-4 text-sm">
              <dl className="grid grid-cols-2 gap-x-3 gap-y-2">
                <dt className="text-muted-foreground">Type</dt><dd className="font-medium">{playItem.mode === "animate" ? "Animated image" : playItem.mode === "promo" ? "Product promo" : "—"}</dd>
                <dt className="text-muted-foreground">Shape</dt><dd className="font-medium">{playItem.aspect_ratio === "adaptive" ? "Matches image" : playItem.aspect_ratio ?? "—"}</dd>
                <dt className="text-muted-foreground">Length</dt><dd className="font-medium">{(playItem.duration ?? loadedDurations[playItem.name]) ? `${playItem.duration ?? loadedDurations[playItem.name]} sec` : "—"}</dd>
                <dt className="text-muted-foreground">Quality</dt><dd className="font-medium">{playItem.resolution ?? "—"}</dd>
                <dt className="text-muted-foreground">Music</dt><dd className="font-medium">{typeof playItem.generate_audio === "boolean" ? (playItem.generate_audio ? "On" : "Off") : "—"}</dd>
              </dl>
              <div><p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Description</p><p className="whitespace-pre-wrap rounded-md border border-border bg-muted/40 p-2 text-xs">{playItem.description || "Not saved for older videos."}</p></div>
              <div className="flex flex-col gap-2"><Button onClick={() => remix(playItem)} disabled={busy}><Wand2 className="mr-2 h-4 w-4 text-accent" /> Remix this video</Button><Button variant="outline" disabled={Boolean(downloading) || !playItem.url} onClick={() => download(playItem.name)}><Download className="mr-2 h-4 w-4" /> Download MP4</Button><Button variant="ghost" className="text-destructive" onClick={() => { setDeleteItem(playItem); setPlayItem(null); }}><Trash2 className="mr-2 h-4 w-4" /> Delete</Button></div>
            </div>
          </div></>}
        </DialogContent>
      </Dialog>
      <AlertDialog open={Boolean(deleteItem)} onOpenChange={(open) => { if (!open && !deleting) setDeleteItem(null); }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Delete this video?</AlertDialogTitle><AlertDialogDescription>This permanently removes the saved clip. This cannot be undone.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel><Button variant="destructive" disabled={deleting} onClick={removeVideo}>{deleting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Delete video</Button></AlertDialogFooter></AlertDialogContent></AlertDialog>
    </div>
  );
}
