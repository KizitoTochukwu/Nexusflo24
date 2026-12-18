import { createFileRoute } from "@tanstack/react-router";
import PlatformOverview from "@/pages/platform-admin/PlatformOverview";

export const Route = createFileRoute("/platform-admin/")({
  ssr: false,
  component: PlatformOverview,
});
