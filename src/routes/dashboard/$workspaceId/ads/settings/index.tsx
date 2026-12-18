import { createFileRoute } from "@tanstack/react-router";
import AdsSettings from "@/pages/dashboard/ads/AdsSettings";

export const Route = createFileRoute("/dashboard/$workspaceId/ads/settings/")({
  ssr: false,
  component: AdsSettings,
});
