import { createFileRoute } from "@tanstack/react-router";
import AdsCampaigns from "@/pages/dashboard/ads/AdsCampaigns";

export const Route = createFileRoute("/dashboard/$workspaceId/ads/campaigns/")({
  ssr: false,
  component: AdsCampaigns,
});
