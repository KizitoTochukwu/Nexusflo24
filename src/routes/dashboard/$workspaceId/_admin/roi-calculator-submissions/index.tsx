import { createFileRoute } from "@tanstack/react-router";
import DashboardRoiSubmissions from "@/pages/dashboard/DashboardRoiSubmissions";

export const Route = createFileRoute("/dashboard/$workspaceId/_admin/roi-calculator-submissions/")({
  ssr: false,
  component: DashboardRoiSubmissions,
});
