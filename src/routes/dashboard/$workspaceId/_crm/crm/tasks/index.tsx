import { createFileRoute } from "@tanstack/react-router";
import DashboardTasks from "@/pages/dashboard/crm/DashboardTasks";

export const Route = createFileRoute("/dashboard/$workspaceId/_crm/crm/tasks/")({
  ssr: false,
  component: DashboardTasks,
});
