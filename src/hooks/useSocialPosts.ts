import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { SOCIAL_MEDIA_BUCKET, SOCIAL_IMAGE_MAX_BYTES, SOCIAL_VIDEO_MAX_BYTES, validateSocialPost, type SocialNetwork } from "@/lib/social/postRules";

export { SOCIAL_NETWORKS, type SocialNetwork } from "@/lib/social/postRules";

export type SocialDestination = {
  id: string;
  network: SocialNetwork;
  status: string;
  last_error: string | null;
  external_url: string | null;
  caption_override: string | null;
  target_name: string | null;
  attempts: number;
};

export type SocialPost = {
  id: string;
  workspace_id: string;
  caption: string;
  media_urls: string[];
  link_url: string | null;
  status: string;
  scheduled_at: string | null;
  published_at: string | null;
  timezone: string;
  created_at: string;
  social_post_destinations: SocialDestination[];
};

export function useSocialPosts(workspaceId: string) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["social-posts", workspaceId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("social_posts")
        .select("*, social_post_destinations(id, network, status, last_error, external_url, caption_override, target_name, attempts)")
        .eq("workspace_id", workspaceId)
        .order("scheduled_at", { ascending: true, nullsFirst: false })
        .order("created_at", { ascending: false })
        .limit(300);
      if (error) throw error;
      return (data ?? []) as unknown as SocialPost[];
    },
    enabled: !!user && !!workspaceId,
    refetchInterval: (q) =>
      (q.state.data as SocialPost[] | undefined)?.some((p) => p.status === "publishing") ? 5000 : false,
  });
}

/** Signed preview URLs for private post images. */
export function useSocialMediaUrls(paths: string[]) {
  return useQuery({
    queryKey: ["social-media-urls", paths],
    queryFn: async () => {
      if (!paths.length) return {} as Record<string, string>;
      const { data, error } = await supabase.storage.from(SOCIAL_MEDIA_BUCKET).createSignedUrls(paths, 3600);
      if (error) throw error;
      return Object.fromEntries((data ?? []).map((d) => [d.path, d.signedUrl])) as Record<string, string>;
    },
    enabled: paths.length > 0,
    staleTime: 30 * 60 * 1000,
  });
}

export async function uploadSocialImage(workspaceId: string, file: File) {
  const isVideo = ["video/mp4", "video/quicktime"].includes(file.type);
  if (!isVideo && !["image/jpeg", "image/png"].includes(file.type)) throw new Error("Use a JPEG or PNG image, or an MP4 or MOV video.");
  if (isVideo && file.size > SOCIAL_VIDEO_MAX_BYTES) throw new Error("Videos must be 100 MB or smaller.");
  if (!isVideo && file.size > SOCIAL_IMAGE_MAX_BYTES) throw new Error("Images must be 8 MB or smaller.");
  const ext = file.type === "image/png" ? "png" : file.type === "video/mp4" ? "mp4" : file.type === "video/quicktime" ? "mov" : "jpg";
  const path = `${workspaceId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from(SOCIAL_MEDIA_BUCKET).upload(path, file, { contentType: file.type });
  if (error) throw error;
  return path;
}

export type SavePostInput = {
  workspaceId: string;
  postId?: string | undefined;
  caption: string;
  overrides: Partial<Record<SocialNetwork, string>>;
  linkUrl: string;
  mediaPaths: string[];
  networks: SocialNetwork[];
  mode: "draft" | "schedule" | "now";
  scheduledAt: string | null; // ISO
  timezone: string;
};

async function invokePublish(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke("social-publish", { body });
  if (error) {
    const ctx = (error as any).context;
    const msg = ctx && typeof ctx.json === "function" ? (await ctx.json().catch(() => null))?.error : null;
    throw new Error(typeof msg === "string" ? msg : "Publishing could not start");
  }
  return data as { results: { network: string; status: string }[] };
}

function publishToast(results: { network: string; status: string }[]) {
  const ok = results.filter((r) => r.status === "published").length;
  const bad = results.filter((r) => r.status === "failed").length;
  if (bad && ok) toast.warning(`Published to ${ok} channel${ok > 1 ? "s" : ""}; ${bad} failed — retry it from the post.`);
  else if (bad) toast.error("Publishing failed. Open the post to see why and retry.");
  else if (ok) toast.success("Published");
}

export function useSaveSocialPost() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (input: SavePostInput) => {
      const problems = validateSocialPost({
        caption: input.caption, overrides: input.overrides, networks: input.networks,
        hasImage: input.mediaPaths.length > 0,
        scheduledAt: input.mode === "schedule" ? input.scheduledAt : null,
        requireSchedule: input.mode === "schedule",
      });
      if (problems.length) throw new Error(problems[0]);
      const destStatus = input.mode === "draft" ? "draft" : "pending";
      const row = {
        caption: input.caption.trim(),
        link_url: input.linkUrl.trim() || null,
        media_urls: input.mediaPaths,
        status: input.mode === "draft" ? "draft" : input.mode === "schedule" ? "scheduled" : "publishing",
        scheduled_at: input.mode === "schedule" ? input.scheduledAt : null,
        timezone: input.timezone,
        updated_by: user?.id ?? null,
        updated_at: new Date().toISOString(),
      };
      let postId = input.postId;
      if (postId) {
        const { error } = await supabase.from("social_posts").update(row).eq("id", postId).eq("workspace_id", input.workspaceId);
        if (error) throw error;
        // Replace only destinations that have not been published.
        const { error: delErr } = await supabase.from("social_post_destinations").delete()
          .eq("post_id", postId).neq("status", "published");
        if (delErr) throw delErr;
      } else {
        const { data, error } = await supabase.from("social_posts")
          .insert({ ...row, workspace_id: input.workspaceId, created_by: user?.id ?? null })
          .select("id").single();
        if (error) throw error;
        postId = data.id;
      }
      const { data: kept } = await supabase.from("social_post_destinations").select("network").eq("post_id", postId);
      const already = new Set((kept ?? []).map((k) => k.network));
      const rows = input.networks.filter((n) => !already.has(n)).map((network) => ({
        workspace_id: input.workspaceId, post_id: postId!, network, status: destStatus,
        caption_override: input.overrides[network]?.trim() || null,
      }));
      if (rows.length) {
        const { error: dErr } = await supabase.from("social_post_destinations").insert(rows);
        if (dErr) {
          if (!input.postId) await supabase.from("social_posts").delete().eq("id", postId);
          throw dErr;
        }
      }
      if (input.mode === "now") return { postId, results: (await invokePublish({ action: "publish_now", post_id: postId })).results };
      return { postId, results: null };
    },
    onSuccess: (res, input) => {
      qc.invalidateQueries({ queryKey: ["social-posts", input.workspaceId] });
      if (res.results) publishToast(res.results);
      else toast.success(input.mode === "schedule" ? "Post scheduled" : "Draft saved");
    },
    onError: (e: any, input) => {
      qc.invalidateQueries({ queryKey: ["social-posts", input.workspaceId] });
      toast.error(e.message || "Could not save the post");
    },
  });
}

export function useRetryDestination(workspaceId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (destinationId: string) => invokePublish({ action: "retry", destination_id: destinationId }),
    onSuccess: (r) => { publishToast(r.results); qc.invalidateQueries({ queryKey: ["social-posts", workspaceId] }); },
    onError: (e: any) => { toast.error(e.message); qc.invalidateQueries({ queryKey: ["social-posts", workspaceId] }); },
  });
}

export function useCancelSocialPost(workspaceId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("social_posts").update({ status: "cancelled", updated_at: new Date().toISOString() })
        .eq("id", id).eq("workspace_id", workspaceId);
      if (error) throw error;
      await supabase.from("social_post_destinations").update({ status: "cancelled" })
        .eq("post_id", id).in("status", ["pending", "draft", "failed"]);
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["social-posts", workspaceId] }); toast.success("Post cancelled — it won't be published"); },
    onError: (e: any) => toast.error(e.message || "Could not cancel the post"),
  });
}

export function useDeleteSocialPost(workspaceId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("social_posts").delete().eq("id", id).eq("workspace_id", workspaceId);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["social-posts", workspaceId] });
      toast.success("Post deleted");
    },
    onError: (e: any) => toast.error(e.message || "Could not delete the post"),
  });
}
