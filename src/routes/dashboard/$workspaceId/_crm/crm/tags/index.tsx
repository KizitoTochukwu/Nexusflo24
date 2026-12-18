import { createFileRoute } from "@tanstack/react-router";
import DashboardCrmTags from "@/pages/dashboard/crm/DashboardCrmTags";

export const Route = createFileRoute("/dashboard/$workspaceId/_crm/crm/tags/")({
  ssr: false,
  component: DashboardCrmTags,
});
