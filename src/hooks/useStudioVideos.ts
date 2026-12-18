import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type StudioVideo = { name: string; path: string; url: string | null; product_name?: string | undefined; aspect_ratio?: string | undefined; duration?: number | undefined; created_at: string };

/** Finished AI Video Studio clips for this workspace, with short-lived preview links (admins only). */
export function useStudioVideos(workspaceId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["studio-videos", workspaceId],
    enabled: enabled && !!workspaceId,
    staleTime: 30 * 60 * 1000, // preview links last an hour
    retry: false,
    queryFn: async (): Promise<StudioVideo[]> => {
      const { data, error } = await supabase.functions.invoke("generate-promo-video", { body: { action: "list", workspace_id: workspaceId } });
      if (error) {
        let msg = error.message;
        try { msg = (await (error as any).context?.json())?.error ?? msg; } catch { /* keep message */ }
        throw new Error(msg);
      }
      return ((data?.items ?? []) as Omit<StudioVideo, "path">[]).map((v) => ({ ...v, path: `${workspaceId}/${v.name}` }));
    },
  });
}
