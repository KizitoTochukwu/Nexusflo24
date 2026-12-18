import { createFileRoute } from "@tanstack/react-router";
import DashboardPipelines from "@/pages/dashboard/crm/DashboardPipelines";

export const Route = createFileRoute("/dashboard/$workspaceId/_crm/crm/pipelines/")({
  ssr: false,
  component: DashboardPipelines,
});
