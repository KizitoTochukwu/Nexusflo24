import { createFileRoute } from "@tanstack/react-router";
import SocialPosts from "@/pages/dashboard/ads/SocialPosts";

export const Route = createFileRoute("/dashboard/$workspaceId/ads/social/")({
  ssr: false,
  component: SocialPosts,
});
