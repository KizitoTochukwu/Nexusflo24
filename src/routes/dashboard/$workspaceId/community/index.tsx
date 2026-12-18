import { createFileRoute } from "@tanstack/react-router";
import DashboardCommunity from "@/pages/dashboard/DashboardCommunity";

export const Route = createFileRoute("/dashboard/$workspaceId/community/")({
  ssr: false,
  component: DashboardCommunity,
});
