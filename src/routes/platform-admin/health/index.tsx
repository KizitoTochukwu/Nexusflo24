import { createFileRoute } from "@tanstack/react-router";
import PlatformHealth from "@/pages/platform-admin/PlatformHealth";

export const Route = createFileRoute("/platform-admin/health/")({
  ssr: false,
  component: PlatformHealth,
});
