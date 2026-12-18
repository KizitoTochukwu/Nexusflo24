import { createFileRoute } from "@tanstack/react-router";
import CfCampaign from "@/pages/dashboard/client-finder/CfCampaign";

export const Route = createFileRoute("/dashboard/$workspaceId/client-finder/outreach/$campaignId/")({
  ssr: false,
  component: CfCampaign,
});
