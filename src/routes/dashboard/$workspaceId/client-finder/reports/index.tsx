import { createFileRoute } from "@tanstack/react-router";
import CfReports from "@/pages/dashboard/client-finder/CfReports";

export const Route = createFileRoute("/dashboard/$workspaceId/client-finder/reports/")({
  ssr: false,
  component: CfReports,
});
