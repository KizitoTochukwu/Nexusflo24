import { createFileRoute } from "@tanstack/react-router";
import DashboardImportExport from "@/pages/dashboard/crm/DashboardImportExport";

export const Route = createFileRoute("/dashboard/$workspaceId/_crm/crm/import-export/")({
  ssr: false,
  component: DashboardImportExport,
});
