import { createFileRoute } from "@tanstack/react-router";
import CompanyProfile from "@/pages/dashboard/crm/CompanyProfile";

export const Route = createFileRoute("/dashboard/$workspaceId/_crm/crm/companies/$companyId/")({
  ssr: false,
  component: CompanyProfile,
});
