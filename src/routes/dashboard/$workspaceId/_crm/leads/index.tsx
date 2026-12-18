import { createFileRoute } from "@tanstack/react-router";
import DashboardLeads from "@/pages/dashboard/DashboardLeads";

export const Route = createFileRoute("/dashboard/$workspaceId/_crm/leads/")({
  ssr: false,
  component: DashboardLeads,
});
