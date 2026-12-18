import { createFileRoute } from "@tanstack/react-router";
import DashboardFunnels from "@/pages/dashboard/DashboardFunnels";

export const Route = createFileRoute("/dashboard/$workspaceId/funnels/")({
  ssr: false,
  component: DashboardFunnels,
});
