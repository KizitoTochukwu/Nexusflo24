import { createFileRoute } from "@tanstack/react-router";
import AdsAutomations from "@/pages/dashboard/ads/AdsAutomations";

export const Route = createFileRoute("/dashboard/$workspaceId/ads/automations/")({
  ssr: false,
  component: AdsAutomations,
});
