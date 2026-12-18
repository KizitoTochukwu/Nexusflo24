import { createFileRoute } from "@tanstack/react-router";
import DashboardCompanies from "@/pages/dashboard/crm/DashboardCompanies";

export const Route = createFileRoute("/dashboard/$workspaceId/_crm/crm/companies/")({
  ssr: false,
  component: DashboardCompanies,
});
