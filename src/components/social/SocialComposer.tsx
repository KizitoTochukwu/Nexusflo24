import { useEffect, useMemo, useRef, useState } from "react";
import { format } from "date-fns";
import { Clock, ImagePlus, Loader2, Send, X, Facebook, Instagram, Linkedin, Globe } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  uploadSocialImage, useSaveSocialPost, useSocialMediaUrls, type SocialPost,
} from "@/hooks/useSocialPosts";
import { SOCIAL_NETWORKS, isVideoPath, captionFor, validateSocialPost, type SocialNetwork } from "@/lib/social/postRules";

const ICONS: Record<SocialNetwork, typeof Facebook> = { facebook: Facebook, instagram: Instagram, linkedin: Linkedin };
const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;

function toLocalInput(iso: string | null) {
  return iso ? format(new Date(iso), "yyyy-MM-dd'T'HH:mm") : "";
}

export function SocialComposer({
  open, onOpenChange, workspaceId, post, linkedInReady, initialDate,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  workspaceId: string;
  post: SocialPost | null;
  linkedInReady: boolean;
  initialDate?: Date | null | undefined;
}) {
  const save = useSaveSocialPost();
  const fileRef = useRef<HTMLInputElement>(null);
  const [caption, setCaption] = useState("");
  const [overrides, setOverrides] = useState<Partial<Record<SocialNetwork, string>>>({});
  const [link, setLink] = useState("");
  const [media, setMedia] = useState<string[]>([]);
  const [networks, setNetworks] = useState<SocialNetwork[]>(["facebook", "instagram"]);
  const [when, setWhen] = useState("");
  const [uploading, setUploading] = useState(false);
  const [tab, setTab] = useState<"all" | SocialNetwork>("all");

  const published = useMemo(
    () => new Set((post?.social_post_destinations ?? []).filter((d) => d.status === "published").map((d) => d.network)),
    [post],
  );

  useEffect(() => {
    if (!open) return;
    setCaption(post?.caption ?? "");
    setLink(post?.link_url ?? "");
    setMedia(post?.media_urls ?? []);
    setWhen(post ? toLocalInput(post.scheduled_at) : initialDate ? `${format(initialDate, "yyyy-MM-dd")}T09:00` : "");
    setNetworks(post ? post.social_post_destinations.map((d) => d.network) : ["facebook", "instagram"]);
    setOverrides(Object.fromEntries((post?.social_post_destinations ?? []).filter((d) => d.caption_override).map((d) => [d.network, d.caption_override!])));
    setTab("all");
  }, [open, post, initialDate]);

  const { data: urls = {} } = useSocialMediaUrls(media);
  const scheduledIso = when ? new Date(when).toISOString() : null;
  const problems = validateSocialPost({ caption, overrides, networks, hasImage: media.length > 0, scheduledAt: scheduledIso });
  if (networks.includes("linkedin") && !published.has("linkedin") && !linkedInReady) problems.push("Connect your LinkedIn Page in Connected Accounts before scheduling or publishing. You can still save a draft.");
  const busy = save.isPending || uploading;

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setUploading(true);
    try {
      const path = await uploadSocialImage(workspaceId, f);
      setMedia([path]);
    } catch (e: any) {
      toast.error(e.message || "Upload failed");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const submit = (mode: "draft" | "schedule" | "now") => {
    if (mode !== "draft" && problems.length) return;
    if (mode === "now" && !window.confirm(when
      ? `You chose ${format(new Date(when), "d MMMM yyyy 'at' HH:mm")} (${TZ}). Publish now ignores that time and posts publicly straight away to ${networks.filter((n) => !published.has(n)).length} channel(s). Publish immediately instead of scheduling?`
      : `Publish now to ${networks.filter((n) => !published.has(n)).length} channel(s)? This posts publicly straight away.`)) return;
    save.mutate(
      { workspaceId, postId: post?.id, caption, overrides, linkUrl: link, mediaPaths: media, networks, mode, scheduledAt: scheduledIso, timezone: TZ },
      { onSuccess: () => onOpenChange(false) },
    );
  };

  const preview = (n: SocialNetwork) => {
    const text = captionFor(n, caption, overrides);
    const img = media[0] ? urls[media[0]] : null;
    const vid = !!media[0] && isVideoPath(media[0]);
    const Icon = ICONS[n];
    return (
      <div key={n} className="overflow-hidden rounded-xl border bg-background text-sm shadow-sm">
        <div className="flex items-center gap-2 border-b px-3 py-2 text-xs font-medium">
          <Icon className="h-3.5 w-3.5 text-primary" /> {SOCIAL_NETWORKS.find((x) => x.value === n)?.short} preview
        </div>
        {n === "instagram" ? (
          <>
            {img ? (vid ? <video src={img} muted className="aspect-square w-full bg-black object-cover" /> : <img src={img} alt="" className="aspect-square w-full object-cover" />) : <div className="flex aspect-square items-center justify-center bg-muted text-xs text-muted-foreground">Instagram needs an image or video</div>}
            <p className="line-clamp-4 whitespace-pre-wrap px-3 py-2 text-xs">{text || "Your caption…"}</p>
          </>
        ) : (
          <>
            <p className="line-clamp-5 whitespace-pre-wrap px-3 py-2 text-xs">{text || "Your caption…"}</p>
            {img && (vid ? <video src={img} muted className="max-h-48 w-full bg-black object-cover" /> : <img src={img} alt="" className="max-h-48 w-full object-cover" />)}
            {link && !img && (
              <div className="flex items-center gap-2 border-t bg-muted/40 px-3 py-2 text-[11px] text-muted-foreground">
                <Globe className="h-3 w-3" /> <span className="truncate">{link}</span>
              </div>
            )}
          </>
        )}
      </div>
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-4xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{post ? "Edit post" : "New social post"}</DialogTitle>
          <DialogDescription>Write once, tailor per channel, then publish now or schedule it.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-6 md:grid-cols-[1fr_280px]">
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Channels</Label>
              <div className="flex flex-wrap gap-3">
                {SOCIAL_NETWORKS.map((n) => {
                  const done = published.has(n.value);
                  return (
                    <label key={n.value} className="flex items-center gap-2 text-sm">
                      <Checkbox
                        checked={networks.includes(n.value)}
                        disabled={done}
                        onCheckedChange={(c) => setNetworks((cur) => c ? [...cur, n.value] : cur.filter((x) => x !== n.value))}
                      />
                      {n.label}{done && <span className="text-[11px] text-muted-foreground">(published)</span>}
                      {n.value === "linkedin" && !linkedInReady && <span className="text-[11px] text-muted-foreground">(not connected)</span>}
                    </label>
                  );
                })}
              </div>
            </div>

            <Tabs value={tab} onValueChange={(v) => setTab(v as any)}>
              <TabsList>
                <TabsTrigger value="all">All channels</TabsTrigger>
                {networks.map((n) => (
                  <TabsTrigger key={n} value={n}>{SOCIAL_NETWORKS.find((x) => x.value === n)?.short}{overrides[n]?.trim() ? " •" : ""}</TabsTrigger>
                ))}
              </TabsList>
              <TabsContent value="all" className="space-y-1.5">
                <Label htmlFor="sp-caption">Caption</Label>
                <Textarea id="sp-caption" rows={6} value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="What do you want to share?" />
                <p className="text-[11px] text-muted-foreground">{caption.length} characters · used for every channel without its own version</p>
              </TabsContent>
              {networks.map((n) => {
                const meta = SOCIAL_NETWORKS.find((x) => x.value === n)!;
                const text = captionFor(n, caption, overrides);
                return (
                  <TabsContent key={n} value={n} className="space-y-1.5">
                    <Label htmlFor={`sp-${n}`}>{meta.short} caption</Label>
                    <Textarea
                      id={`sp-${n}`} rows={6} value={overrides[n] ?? ""}
                      onChange={(e) => setOverrides((o) => ({ ...o, [n]: e.target.value }))}
                      placeholder={caption || `Leave empty to use the main caption`}
                    />
                    <p className={`text-[11px] ${text.length > meta.limit ? "text-destructive" : "text-muted-foreground"}`}>
                      {text.length.toLocaleString()} / {meta.limit.toLocaleString()} {overrides[n]?.trim() ? "· custom version" : "· using main caption"}
                    </p>
                  </TabsContent>
                );
              })}
            </Tabs>

            <div className="space-y-1.5">
              <Label>Image or video</Label>
              {media[0] ? (
                <div className="relative inline-block">
                  {!urls[media[0]] ? <div className="h-28 w-28 rounded-lg bg-muted" />
                    : isVideoPath(media[0]) ? <video src={urls[media[0]]} controls muted className="h-40 rounded-lg border bg-black" />
                    : <img src={urls[media[0]]} alt="Post image" className="h-28 rounded-lg border object-cover" />}
                  <Button type="button" size="icon" variant="secondary" className="absolute right-1 top-1 h-6 w-6" aria-label="Remove media" onClick={() => setMedia([])}>
                    <X className="h-3 w-3" />
                  </Button>
                </div>
              ) : (
                <Button type="button" variant="outline" className="gap-2" disabled={uploading} onClick={() => fileRef.current?.click()}>
                  {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />} Upload image or video
                </Button>
              )}
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,video/mp4,video/quicktime" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
              <p className="text-[11px] text-muted-foreground">JPEG or PNG up to 8 MB, or MP4/MOV video up to 100 MB. Instagram needs one; videos post as Reels. Square or 4:5 looks best.</p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="sp-link">Link (optional)</Label>
                <Input id="sp-link" type="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://nexusflo24.com/academy" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="sp-when">Publish time</Label>
                <Input id="sp-when" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
                <p className="text-[11px] text-muted-foreground">Time zone: {TZ}</p>
                {when && <p className="text-xs font-medium text-primary">Choose Schedule to queue this post for the selected time.</p>}
              </div>
            </div>

            {problems.length > 0 && (
              <ul className="space-y-0.5 rounded-lg border border-destructive/30 bg-destructive/5 p-2 text-xs text-destructive">
                {problems.map((p) => <li key={p}>• {p}</li>)}
              </ul>
            )}

            <div className="flex flex-wrap justify-end gap-2 border-t pt-4">
              <Button variant="outline" disabled={busy || !networks.length} onClick={() => submit("draft")}>Save draft</Button>
              <Button variant={when ? "default" : "outline"} className="gap-2" disabled={busy || problems.length > 0 || !when} onClick={() => submit("schedule")}><Clock className="h-4 w-4" />Schedule</Button>
              <Button variant={when ? "outline" : "default"} className="gap-2" disabled={busy || problems.length > 0} onClick={() => submit("now")}>
                {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Publish now
              </Button>
            </div>
          </div>
          <div className="space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Preview</p>
            {networks.length ? networks.map(preview) : <p className="text-xs text-muted-foreground">Pick a channel to preview.</p>}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
