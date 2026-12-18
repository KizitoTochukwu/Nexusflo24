import { createFileRoute } from "@tanstack/react-router";
import AdsWorkspaceLayout from "@/components/ads/AdsWorkspaceLayout";

export const Route = createFileRoute("/dashboard/$workspaceId/ads")({
  ssr: false,
  component: AdsWorkspaceLayout,
});
