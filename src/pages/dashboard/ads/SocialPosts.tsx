import { useMemo, useState } from "react";
import { format, isSameDay, startOfDay } from "date-fns";
import { CalendarDays, Plus, Trash2, Info, Loader2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useSearchParams } from "react-router-dom";
import { useWorkspaceId } from "@/hooks/useWorkspaceId";
import { useWorkspaceRole } from "@/hooks/useWorkspaceRole";
import {
  SOCIAL_NETWORKS, useDeleteSocialPost, useSaveSocialPost, useSocialPosts,
  type SocialNetwork, type SocialPost,
} from "@/hooks/useSocialPosts";
import { AdsEmptyState, StatusPill } from "@/components/ads/AdsPrimitives";

const NETWORK_LABEL: Record<string, string> = { facebook: "Facebook", instagram: "Instagram", linkedin: "LinkedIn" };

export default function SocialPosts() {
  const workspaceId = useWorkspaceId();
  const { canManage } = useWorkspaceRole();
  const [params, setParams] = useSearchParams();
  const filter = params.get("view") ?? "upcoming";
  const { data: posts = [], isLoading, error } = useSocialPosts(workspaceId);
  const del = useDeleteSocialPost(workspaceId);
  const [open, setOpen] = useState(false);

  const visible = useMemo(() => {
    if (filter === "drafts") return posts.filter((p) => p.status === "draft");
    if (filter === "all") return posts;
    return posts.filter((p) => p.status !== "draft");
  }, [posts, filter]);

  const groups = useMemo(() => {
    const map = new Map<string, { day: Date | null; items: SocialPost[] }>();
    visible.forEach((p) => {
      const d = p.scheduled_at ? startOfDay(new Date(p.scheduled_at)) : null;
      const key = d ? d.toISOString() : "unscheduled";
      if (!map.has(key)) map.set(key, { day: d, items: [] });
      map.get(key)!.items.push(p);
    });
    return [...map.values()];
  }, [visible]);

  return (
    <div className="space-y-4 pb-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Social posts</h1>
          <p className="text-sm text-muted-foreground">Plan organic posts for Facebook, Instagram and LinkedIn in one place.</p>
        </div>
        {canManage && (
          <Button className="gap-2" onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> New post</Button>
        )}
      </div>

      <Card className="border-accent/40 bg-accent/5">
        <CardContent className="flex gap-2 p-3 text-xs text-muted-foreground">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
          <span>Automatic publishing is being switched on next. Scheduled posts are saved and queued now; they will publish once your Facebook, Instagram or LinkedIn page is connected for posting.</span>
        </CardContent>
      </Card>

      <Tabs value={filter} onValueChange={(v) => setParams((p) => { p.set("view", v); return p; }, { replace: true })}>
        <TabsList>
          <TabsTrigger value="upcoming">Scheduled</TabsTrigger>
          <TabsTrigger value="drafts">Drafts</TabsTrigger>
          <TabsTrigger value="all">All</TabsTrigger>
        </TabsList>
      </Tabs>

      {isLoading ? (
        <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-20 w-full rounded-xl" />)}</div>
      ) : error ? (
        <Card><CardContent className="p-6 text-sm text-destructive">Could not load posts. Please refresh.</CardContent></Card>
      ) : visible.length === 0 ? (
        <AdsEmptyState
          icon={CalendarDays}
          title={filter === "drafts" ? "No drafts yet" : "Nothing scheduled yet"}
          description="Write one caption, pick your channels and choose a time. Your posts will appear here by date."
          action={canManage ? <Button onClick={() => setOpen(true)}>Create your first post</Button> : undefined}
        />
      ) : (
        <div className="space-y-5">
          {groups.map((g) => (
            <section key={g.day?.toISOString() ?? "none"} className="space-y-2">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {g.day ? (isSameDay(g.day, new Date()) ? "Today" : format(g.day, "EEEE d MMMM yyyy")) : "Not scheduled"}
              </h2>
              {g.items.map((p) => (
                <Card key={p.id} className="border-border/60">
                  <CardContent className="flex items-start gap-3 p-4">
                    <div className="w-14 shrink-0 text-sm font-semibold text-primary">
                      {p.scheduled_at ? format(new Date(p.scheduled_at), "HH:mm") : "—"}
                    </div>
                    <div className="min-w-0 flex-1 space-y-2">
                      <p className="line-clamp-3 whitespace-pre-wrap text-sm">{p.caption}</p>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusPill status={p.status} />
                        {p.social_post_destinations.map((d) => (
                          <Badge key={d.id} variant="outline" className="text-[11px]" title={d.last_error ?? undefined}>
                            {NETWORK_LABEL[d.network] ?? d.network} · {d.status}
                          </Badge>
                        ))}
                      </div>
                    </div>
                    {canManage && (
                      <Button
                        variant="ghost" size="icon" aria-label="Delete post"
                        disabled={del.isPending}
                        onClick={() => { if (window.confirm("Delete this post?")) del.mutate(p.id); }}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </CardContent>
                </Card>
              ))}
            </section>
          ))}
        </div>
      )}

      <ComposerDialog open={open} onOpenChange={setOpen} workspaceId={workspaceId} />
    </div>
  );
}

function ComposerDialog({ open, onOpenChange, workspaceId }: { open: boolean; onOpenChange: (o: boolean) => void; workspaceId: string }) {
  const save = useSaveSocialPost();
  const [caption, setCaption] = useState("");
  const [link, setLink] = useState("");
  const [networks, setNetworks] = useState<SocialNetwork[]>(["facebook", "instagram"]);
  const [when, setWhen] = useState("");

  const tightest = SOCIAL_NETWORKS.filter((n) => networks.includes(n.value)).reduce((m, n) => Math.min(m, n.limit), Infinity);
  const tooLong = Number.isFinite(tightest) && caption.length > tightest;

  const submit = (schedule: boolean) => {
    save.mutate(
      { workspaceId, caption, linkUrl: link, networks, scheduledAt: schedule && when ? new Date(when).toISOString() : null },
      { onSuccess: () => { setCaption(""); setLink(""); setWhen(""); onOpenChange(false); } },
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>New social post</DialogTitle>
          <DialogDescription>One caption, posted to every channel you choose.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Channels</Label>
            <div className="flex flex-wrap gap-3">
              {SOCIAL_NETWORKS.map((n) => (
                <label key={n.value} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={networks.includes(n.value)}
                    onCheckedChange={(c) => setNetworks((cur) => c ? [...cur, n.value] : cur.filter((x) => x !== n.value))}
                  />
                  {n.label}
                </label>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sp-caption">Caption</Label>
            <Textarea id="sp-caption" rows={5} value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="What do you want to share?" />
            <p className={`text-right text-[11px] ${tooLong ? "text-destructive" : "text-muted-foreground"}`}>
              {caption.length}{Number.isFinite(tightest) ? ` / ${tightest}` : ""}
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sp-link">Link (optional)</Label>
            <Input id="sp-link" type="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://nexusflo24.com/academy" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sp-when">Publish time</Label>
            <Input id="sp-when" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
            <p className="text-[11px] text-muted-foreground">Uses your device's time zone.</p>
          </div>
        </div>
        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" disabled={save.isPending || tooLong} onClick={() => submit(false)}>Save draft</Button>
          <Button disabled={save.isPending || tooLong || !when} onClick={() => submit(true)} className="gap-2">
            {save.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Schedule
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
