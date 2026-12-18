import { createFileRoute } from "@tanstack/react-router";
import CfSettings from "@/pages/dashboard/client-finder/CfSettings";

export const Route = createFileRoute("/dashboard/$workspaceId/client-finder/settings/")({
  ssr: false,
  component: CfSettings,
});
