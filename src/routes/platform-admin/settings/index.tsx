import { createFileRoute } from "@tanstack/react-router";
import PlatformSettings from "@/pages/platform-admin/PlatformSettings";

export const Route = createFileRoute("/platform-admin/settings/")({
  ssr: false,
  component: PlatformSettings,
});
