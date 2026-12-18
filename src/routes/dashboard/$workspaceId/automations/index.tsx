import { createFileRoute } from "@tanstack/react-router";
import DashboardAutomations from "@/pages/dashboard/DashboardAutomations";

export const Route = createFileRoute("/dashboard/$workspaceId/automations/")({
  ssr: false,
  component: DashboardAutomations,
});
