import { createFileRoute } from "@tanstack/react-router";
import FunnelDetailPage from "@/pages/dashboard/FunnelDetailPage";

export const Route = createFileRoute("/dashboard/$workspaceId/funnels/$funnelId/")({
  ssr: false,
  component: FunnelDetailPage,
});
