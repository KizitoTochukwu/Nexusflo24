import { createFileRoute } from "@tanstack/react-router";
import DashboardAnalytics from "@/pages/dashboard/DashboardAnalytics";

export const Route = createFileRoute("/dashboard/$workspaceId/analytics/")({
  ssr: false,
  component: DashboardAnalytics,
});
