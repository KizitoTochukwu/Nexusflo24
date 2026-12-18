import { createFileRoute } from "@tanstack/react-router";
import DashboardCrmInsights from "@/pages/dashboard/crm/DashboardCrmInsights";

export const Route = createFileRoute("/dashboard/$workspaceId/_crm/crm/insights/")({
  ssr: false,
  component: DashboardCrmInsights,
});
