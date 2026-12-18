import { createFileRoute } from "@tanstack/react-router";
import PromoVideoStudio from "@/pages/dashboard/PromoVideoStudio";

export const Route = createFileRoute("/dashboard/$workspaceId/promo-video/")({
  ssr: false,
  component: PromoVideoStudio,
});
