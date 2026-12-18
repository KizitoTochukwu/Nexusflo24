import { createFileRoute } from "@tanstack/react-router";
import DashboardDeals from "@/pages/dashboard/crm/DashboardDeals";

export const Route = createFileRoute("/dashboard/$workspaceId/_crm/crm/deals/")({
  ssr: false,
  component: DashboardDeals,
});
