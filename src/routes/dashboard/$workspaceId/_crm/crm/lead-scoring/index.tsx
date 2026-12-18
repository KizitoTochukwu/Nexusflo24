import { createFileRoute } from "@tanstack/react-router";
import DashboardLeadScoring from "@/pages/dashboard/crm/DashboardLeadScoring";

export const Route = createFileRoute("/dashboard/$workspaceId/_crm/crm/lead-scoring/")({
  ssr: false,
  component: DashboardLeadScoring,
});
