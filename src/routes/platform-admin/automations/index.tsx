import { createFileRoute } from "@tanstack/react-router";
import PlatformAutomations from "@/pages/platform-admin/PlatformAutomations";

export const Route = createFileRoute("/platform-admin/automations/")({
  ssr: false,
  component: PlatformAutomations,
});
