import { createFileRoute } from "@tanstack/react-router";
import DashboardWorkflows from "@/pages/dashboard/DashboardWorkflows";

export const Route = createFileRoute("/dashboard/$workspaceId/_admin/workflows/")({
  ssr: false,
  component: DashboardWorkflows,
});
