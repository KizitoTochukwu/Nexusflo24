import { createFileRoute } from "@tanstack/react-router";
import AdsAttribution from "@/pages/dashboard/ads/AdsAttribution";

export const Route = createFileRoute("/dashboard/$workspaceId/ads/attribution/")({
  ssr: false,
  component: AdsAttribution,
});
