import { createFileRoute } from "@tanstack/react-router";
import DashboardForms from "@/pages/dashboard/DashboardForms";

export const Route = createFileRoute("/dashboard/$workspaceId/forms/")({
  ssr: false,
  component: DashboardForms,
});
