import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";

export type SocialNetwork = "facebook" | "instagram" | "linkedin";

export const SOCIAL_NETWORKS: { value: SocialNetwork; label: string; limit: number }[] = [
  { value: "facebook", label: "Facebook Page", limit: 63206 },
  { value: "instagram", label: "Instagram Business", limit: 2200 },
  { value: "linkedin", label: "LinkedIn Page", limit: 3000 },
];

export type SocialDestination = {
  id: string;
  network: SocialNetwork;
  status: string;
  last_error: string | null;
  external_url: string | null;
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
        .select("*, social_post_destinations(id, network, status, last_error, external_url)")
        .eq("workspace_id", workspaceId)
        .order("scheduled_at", { ascending: true, nullsFirst: false })
        .order("created_at", { ascending: false })
        .limit(300);
      if (error) throw error;
      return (data ?? []) as unknown as SocialPost[];
    },
    enabled: !!user && !!workspaceId,
  });
}

export type SavePostInput = {
  workspaceId: string;
  caption: string;
  linkUrl: string;
  networks: SocialNetwork[];
  scheduledAt: string | null; // ISO
};

export function useSaveSocialPost() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (input: SavePostInput) => {
      const caption = input.caption.trim();
      if (!caption) throw new Error("Write a caption first.");
      if (!input.networks.length) throw new Error("Choose at least one channel.");
      if (input.scheduledAt && new Date(input.scheduledAt).getTime() < Date.now() - 60_000) {
        throw new Error("Pick a time in the future.");
      }
      const { data: post, error } = await supabase
        .from("social_posts")
        .insert({
          workspace_id: input.workspaceId,
          created_by: user?.id ?? null,
          caption,
          link_url: input.linkUrl.trim() || null,
          status: input.scheduledAt ? "scheduled" : "draft",
          scheduled_at: input.scheduledAt,
        })
        .select("id")
        .single();
      if (error) throw error;
      const { error: dErr } = await supabase.from("social_post_destinations").insert(
        input.networks.map((network) => ({
          workspace_id: input.workspaceId,
          post_id: post.id,
          network,
          status: input.scheduledAt ? "pending" : "draft",
        })),
      );
      if (dErr) {
        await supabase.from("social_posts").delete().eq("id", post.id);
        throw dErr;
      }
      return post.id;
    },
    onSuccess: (_id, input) => {
      qc.invalidateQueries({ queryKey: ["social-posts", input.workspaceId] });
      toast.success(input.scheduledAt ? "Post scheduled" : "Draft saved");
    },
    onError: (e: any) => toast.error(e.message || "Could not save the post"),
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
