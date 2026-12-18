import { createFileRoute } from "@tanstack/react-router";
import DashboardMessages from "@/pages/dashboard/DashboardMessages";

export const Route = createFileRoute("/dashboard/$workspaceId/messages/")({
  ssr: false,
  component: DashboardMessages,
});
