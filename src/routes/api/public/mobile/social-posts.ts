import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiGet, apiHandlers } from "@/lib/api-route";

const Post = z.object({
  id: z.uuid(),
  caption: z.string(),
  status: z.string(),
  scheduledAt: z.iso.datetime({ offset: true }).nullable(),
  publishedAt: z.iso.datetime({ offset: true }).nullable(),
  createdAt: z.iso.datetime({ offset: true }),
  networks: z.array(z.object({ network: z.string(), status: z.string() })),
});

const iso = (value: string | null) => (value ? new Date(value).toISOString() : null);

export const Route = createFileRoute("/api/public/mobile/social-posts")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobileSocialPosts",
        summary: "A workspace's social posts with each network's publishing status",
        input: z.object({ workspaceId: z.uuid() }),
        output: z.object({ posts: z.array(Post) }),
        handler: async ({ input, supabase }) => {
          const posts = await supabase
            .from("social_posts")
            .select("id, caption, status, scheduled_at, published_at, created_at")
            .eq("workspace_id", input.workspaceId)
            .order("created_at", { ascending: false })
            .order("id")
            .limit(60);
          if (posts.error) throw posts.error;
          const ids = posts.data.map((p) => p.id);
          const dest = ids.length
            ? await supabase.from("social_post_destinations").select("post_id, network, status").in("post_id", ids)
            : { data: [], error: null };
          if (dest.error) throw dest.error;
          return {
            posts: posts.data.map((p) => ({
              id: p.id,
              caption: p.caption ?? "",
              status: p.status,
              scheduledAt: iso(p.scheduled_at),
              publishedAt: iso(p.published_at),
              createdAt: new Date(p.created_at).toISOString(),
              networks: (dest.data ?? []).filter((d) => d.post_id === p.id).map((d) => ({ network: d.network, status: d.status })),
            })),
          };
        },
      }),
    ),
  },
});
