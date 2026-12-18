import { createFileRoute } from "@tanstack/react-router";
import DashboardSettings from "@/pages/dashboard/DashboardSettings";

export const Route = createFileRoute("/dashboard/$workspaceId/settings/$")({
  ssr: false,
  component: DashboardSettings,
});
