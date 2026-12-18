import { useMemo, useState } from "react";
import { format, isSameDay, startOfDay, startOfMonth } from "date-fns";
import {
  CalendarDays, Plus, Trash2, Loader2, ExternalLink, RotateCcw, Pencil, Ban, List, AlertTriangle, CheckCircle2,
} from "lucide-react";
import { Link, useSearchParams } from "@/lib/router-compat";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { useWorkspaceId } from "@/hooks/useWorkspaceId";
import { useWorkspaceRole } from "@/hooks/useWorkspaceRole";
import {
  useCancelSocialPost, useDeleteSocialPost, useRetryDestination, useSocialMediaUrls, useSocialPosts,
  type SocialDestination, type SocialPost,
} from "@/hooks/useSocialPosts";
import { AdsEmptyState, StatusPill } from "@/components/ads/AdsPrimitives";
import { SocialComposer } from "@/components/social/SocialComposer";
import { SocialCalendar } from "@/components/social/SocialCalendar";

const NETWORK_LABEL: Record<string, string> = { facebook: "Facebook", instagram: "Instagram", linkedin: "LinkedIn" };
const EDITABLE = new Set(["draft", "scheduled", "failed", "partially_published"]);

function useMetaPosting(workspaceId: string) {
  return useQuery({
    queryKey: ["social-meta-posting", workspaceId],
    queryFn: async () => {
      const { data } = await supabase.from("ad_connections").select("status, scopes, is_demo, last_error")
        .eq("workspace_id", workspaceId).eq("provider", "meta").maybeSingle();
      if (!data || data.is_demo) return { state: "missing" as const, error: null };
      const scopes: string[] = (data.scopes as string[]) ?? [];
      const ready = scopes.includes("pages_manage_posts") && scopes.includes("instagram_content_publish");
      return { state: ready ? ("ready" as const) : ("reconnect" as const), error: data.last_error as string | null };
    },
    enabled: !!workspaceId,
  });
}

export default function SocialPosts() {
  const workspaceId = useWorkspaceId();
  const { canManage } = useWorkspaceRole();
  const [params, setParams] = useSearchParams();
  const layout = params.get("layout") ?? "list";
  const filter = params.get("view") ?? (layout === "calendar" ? "all" : "upcoming");
  const { data: posts = [], isLoading, error } = useSocialPosts(workspaceId);
  const { data: meta } = useMetaPosting(workspaceId);
  const { data: linkedin } = useQuery({
    queryKey: ["social-linkedin-posting", workspaceId],
    enabled: !!workspaceId,
    queryFn: async () => {
      const { data, error } = await supabase.from("ad_connections").select("status, scopes, is_demo, token_expires_at, last_error")
        .eq("workspace_id", workspaceId).eq("provider", "linkedin").maybeSingle();
      if (error) throw error;
      const expired = data?.token_expires_at && Date.parse(data.token_expires_at) <= Date.now();
      return { ready: !!data && !data.is_demo && data.status === "connected" && !expired && data.scopes.includes("w_organization_social") };
    },
  });
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<SocialPost | null>(null);
  const [initialDate, setInitialDate] = useState<Date | null>(null);
  const [month, setMonth] = useState(startOfMonth(new Date()));
  const setParam = (k: string, v: string) => setParams((p) => { p.set(k, v); return p; }, { replace: true });

  const visible = useMemo(() => {
    switch (filter) {
      case "drafts": return posts.filter((p) => p.status === "draft");
      case "published": return posts.filter((p) => ["published", "partially_published"].includes(p.status));
      case "failed": return posts.filter((p) => p.status === "failed" || p.social_post_destinations.some((d) => d.status === "failed"));
      case "all": return posts;
      default: return posts.filter((p) => ["scheduled", "publishing"].includes(p.status));
    }
  }, [posts, filter]);

  const groups = useMemo(() => {
    const map = new Map<string, { day: Date | null; items: SocialPost[] }>();
    visible.forEach((p) => {
      const at = p.scheduled_at ?? p.published_at;
      const d = at ? startOfDay(new Date(at)) : null;
      const key = d ? d.toISOString() : "unscheduled";
      if (!map.has(key)) map.set(key, { day: d, items: [] });
      map.get(key)!.items.push(p);
    });
    return [...map.values()];
  }, [visible]);

  const failedCount = posts.filter((p) => p.social_post_destinations.some((d) => d.status === "failed")).length;
  const openEditor = (p: SocialPost | null, date: Date | null = null) => { setEditing(p); setInitialDate(date); setOpen(true); };

  return (
    <div className="space-y-4 pb-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Social posts</h1>
          <p className="text-sm text-muted-foreground">Write, schedule and publish to Facebook, Instagram and LinkedIn.</p>
        </div>
        {canManage && <Button className="gap-2" onClick={() => openEditor(null)}><Plus className="h-4 w-4" /> New post</Button>}
      </div>

      <ChannelReadiness meta={meta} linkedInReady={linkedin?.ready ?? false} workspaceId={workspaceId} />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Tabs value={filter} onValueChange={(v) => setParam("view", v)}>
          <TabsList>
            <TabsTrigger value="upcoming">Scheduled</TabsTrigger>
            <TabsTrigger value="drafts">Drafts</TabsTrigger>
            <TabsTrigger value="published">Published</TabsTrigger>
            <TabsTrigger value="failed">Needs attention{failedCount ? ` (${failedCount})` : ""}</TabsTrigger>
            <TabsTrigger value="all">All</TabsTrigger>
          </TabsList>
        </Tabs>
        <Tabs value={layout} onValueChange={(v) => setParams((p) => {
          p.set("layout", v);
          if (v === "calendar") p.set("view", "all");
          return p;
        }, { replace: true })}>
          <TabsList>
            <TabsTrigger value="list" className="gap-1.5"><List className="h-3.5 w-3.5" /> List</TabsTrigger>
            <TabsTrigger value="calendar" className="gap-1.5"><CalendarDays className="h-3.5 w-3.5" /> Calendar</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {isLoading ? (
        <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-20 w-full rounded-xl" />)}</div>
      ) : error ? (
        <Card><CardContent className="p-6 text-sm text-destructive">Could not load posts. Please refresh.</CardContent></Card>
      ) : layout === "calendar" ? (
        <div className="space-y-2">
          {canManage && <p className="text-xs text-muted-foreground">Click a date to create a post, or an existing post to edit it.</p>}
          <SocialCalendar posts={visible} month={month} onMonth={setMonth} onOpen={(p) => canManage && EDITABLE.has(p.status) ? openEditor(p) : undefined}
            onCreate={canManage ? (date) => openEditor(null, date) : undefined} />
        </div>
      ) : visible.length === 0 ? (
        <AdsEmptyState
          icon={CalendarDays}
          title={filter === "drafts" ? "No drafts yet" : filter === "failed" ? "Nothing needs attention" : filter === "published" ? "Nothing published yet" : "Nothing scheduled yet"}
          description="Write one caption, tailor it per channel, add an image and choose a time."
          action={canManage && filter !== "failed" ? <Button onClick={() => openEditor(null)}>Create a post</Button> : undefined}
        />
      ) : (
        <div className="space-y-5">
          {groups.map((g) => (
            <section key={g.day?.toISOString() ?? "none"} className="space-y-2">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {g.day ? (isSameDay(g.day, new Date()) ? "Today" : format(g.day, "EEEE d MMMM yyyy")) : "Not scheduled"}
              </h2>
              {g.items.map((p) => (
                <PostCard key={p.id} post={p} workspaceId={workspaceId} canManage={canManage} onEdit={() => openEditor(p)} />
              ))}
            </section>
          ))}
        </div>
      )}

      <SocialComposer open={open} onOpenChange={setOpen} workspaceId={workspaceId} post={editing} initialDate={initialDate} linkedInReady={linkedin?.ready ?? false} />
    </div>
  );
}

function ChannelReadiness({ meta, linkedInReady, workspaceId }: { meta?: { state: "missing" | "reconnect" | "ready"; error: string | null } | undefined; linkedInReady: boolean; workspaceId: string }) {
  if (!meta) return null;
  const accounts = `/dashboard/${workspaceId}/ads/accounts`;
  const rows = [
    {
      name: "Facebook & Instagram",
      ok: meta.state === "ready",
      text: meta.state === "ready" ? "Ready to post" : meta.state === "missing" ? "Connect Meta to post" : "Reconnect Meta to allow posting",
    },
    { name: "LinkedIn", ok: linkedInReady, text: linkedInReady ? "Ready for scheduled Page posts" : "Connect or replace your Page token to publish" },
  ];
  return (
    <Card className="border-border/60">
      <CardContent className="flex flex-wrap items-center gap-x-6 gap-y-2 p-3 text-xs">
        {rows.map((r) => (
          <span key={r.name} className="flex items-center gap-1.5">
            {r.ok ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> : <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />}
            <span className="font-medium">{r.name}:</span> <span className="text-muted-foreground">{r.text}</span>
          </span>
        ))}
        {(meta.state !== "ready" || !linkedInReady) && (
          <Button asChild size="sm" variant="outline" className="ml-auto h-7 text-xs"><Link to={accounts}>Connected accounts</Link></Button>
        )}
      </CardContent>
    </Card>
  );
}

function PostCard({ post: p, workspaceId, canManage, onEdit }: { post: SocialPost; workspaceId: string; canManage: boolean; onEdit: () => void }) {
  const del = useDeleteSocialPost(workspaceId);
  const cancel = useCancelSocialPost(workspaceId);
  const retry = useRetryDestination(workspaceId);
  const { data: urls = {} } = useSocialMediaUrls(p.media_urls.slice(0, 1));
  const thumb = p.media_urls[0] ? urls[p.media_urls[0]] : null;
  const at = p.scheduled_at ?? p.published_at;
  const anyPublished = p.social_post_destinations.some((d) => d.status === "published");

  return (
    <Card className="border-border/60">
      <CardContent className="flex items-start gap-3 p-4">
        <div className="w-14 shrink-0 text-sm font-semibold text-primary">{at ? format(new Date(at), "HH:mm") : "—"}</div>
        {thumb && <img src={thumb} alt="" className="h-14 w-14 shrink-0 rounded-lg border object-cover" />}
        <div className="min-w-0 flex-1 space-y-2">
          <p className="line-clamp-3 whitespace-pre-wrap text-sm">{p.caption}</p>
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusPill status={p.status} />
            {p.social_post_destinations.map((d) => <DestinationBadge key={d.id} d={d} canRetry={canManage && p.status !== "cancelled"} retrying={retry.isPending && retry.variables === d.id} onRetry={() => retry.mutate(d.id)} />)}
          </div>
          {p.social_post_destinations.filter((d) => d.status === "failed" && d.last_error).map((d) => (
            <p key={d.id} className="text-xs text-destructive"><span className="font-medium">{NETWORK_LABEL[d.network]}:</span> {d.last_error}</p>
          ))}
        </div>
        {canManage && (
          <div className="flex shrink-0 gap-0.5">
            {EDITABLE.has(p.status) && <Button variant="ghost" size="icon" aria-label="Edit post" onClick={onEdit}><Pencil className="h-4 w-4" /></Button>}
            {["scheduled", "draft", "failed"].includes(p.status) && (
              <Button variant="ghost" size="icon" aria-label="Cancel post" disabled={cancel.isPending}
                onClick={() => { if (window.confirm("Cancel this post? It won't be published.")) cancel.mutate(p.id); }}>
                <Ban className="h-4 w-4" />
              </Button>
            )}
            <Button variant="ghost" size="icon" aria-label="Delete post" disabled={del.isPending}
              onClick={() => { if (window.confirm(anyPublished ? "Remove this post from NexusFlo24? Published copies stay live on each network." : "Delete this post?")) del.mutate(p.id); }}>
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function DestinationBadge({ d, canRetry, retrying, onRetry }: { d: SocialDestination; canRetry: boolean; retrying: boolean; onRetry: () => void }) {
  const label = `${NETWORK_LABEL[d.network] ?? d.network} · ${d.status.replace(/_/g, " ")}`;
  return (
    <span className="inline-flex items-center gap-1">
      <Badge variant="outline" className={`text-[11px] ${d.status === "failed" ? "border-destructive/40 text-destructive" : d.status === "published" ? "border-emerald-500/40 text-emerald-700" : ""}`}>
        {d.status === "publishing" && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}{label}
      </Badge>
      {d.status === "published" && d.external_url && (
        <a href={d.external_url} target="_blank" rel="noreferrer" className="text-primary" aria-label={`View on ${NETWORK_LABEL[d.network]}`}>
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      )}
      {d.status === "failed" && canRetry && (
        <Button size="sm" variant="ghost" className="h-6 gap-1 px-1.5 text-[11px]" disabled={retrying} onClick={onRetry}>
          {retrying ? <Loader2 className="h-3 w-3 animate-spin" /> : <RotateCcw className="h-3 w-3" />} Retry
        </Button>
      )}
    </span>
  );
}
