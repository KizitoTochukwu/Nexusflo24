import { createFileRoute } from "@tanstack/react-router";
import DashboardCrmSettings from "@/pages/dashboard/crm/DashboardCrmSettings";

export const Route = createFileRoute("/dashboard/$workspaceId/_crm/crm/settings/")({
  ssr: false,
  component: DashboardCrmSettings,
});
