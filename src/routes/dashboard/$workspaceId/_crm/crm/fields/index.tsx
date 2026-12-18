import { createFileRoute } from "@tanstack/react-router";
import DashboardCrmFields from "@/pages/dashboard/crm/DashboardCrmFields";

export const Route = createFileRoute("/dashboard/$workspaceId/_crm/crm/fields/")({
  ssr: false,
  component: DashboardCrmFields,
});
