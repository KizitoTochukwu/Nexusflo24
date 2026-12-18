import { createFileRoute } from "@tanstack/react-router";
import AdsOverview from "@/pages/dashboard/ads/AdsOverview";

export const Route = createFileRoute("/dashboard/$workspaceId/ads/overview/")({
  ssr: false,
  component: AdsOverview,
});
