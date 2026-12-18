import { createFileRoute } from "@tanstack/react-router";
import DashboardAcademy from "@/pages/dashboard/DashboardAcademy";

export const Route = createFileRoute("/dashboard/$workspaceId/academy/$slug/")({
  ssr: false,
  component: DashboardAcademy,
});
