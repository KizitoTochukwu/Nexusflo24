import { createFileRoute } from "@tanstack/react-router";
import DashboardContacts from "@/pages/dashboard/crm/DashboardContacts";

export const Route = createFileRoute("/dashboard/$workspaceId/_crm/crm/contacts/")({
  ssr: false,
  component: DashboardContacts,
});
