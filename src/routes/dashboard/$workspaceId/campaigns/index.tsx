import { createFileRoute } from "@tanstack/react-router";
import DashboardCampaigns from "@/pages/dashboard/DashboardCampaigns";

export const Route = createFileRoute("/dashboard/$workspaceId/campaigns/")({
  ssr: false,
  component: DashboardCampaigns,
});
