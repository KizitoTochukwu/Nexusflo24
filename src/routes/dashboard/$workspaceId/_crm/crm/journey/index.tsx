import { createFileRoute } from "@tanstack/react-router";
import DashboardCustomerJourney from "@/pages/dashboard/crm/DashboardCustomerJourney";

export const Route = createFileRoute("/dashboard/$workspaceId/_crm/crm/journey/")({
  ssr: false,
  component: DashboardCustomerJourney,
});
