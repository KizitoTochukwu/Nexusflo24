import { createFileRoute } from "@tanstack/react-router";
import PlatformIntegrations from "@/pages/platform-admin/PlatformIntegrations";

export const Route = createFileRoute("/platform-admin/integrations/")({
  ssr: false,
  component: PlatformIntegrations,
});
