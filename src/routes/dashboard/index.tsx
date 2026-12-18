import { createFileRoute } from "@tanstack/react-router";
import DashboardRedirect from "@/pages/DashboardRedirect";

export const Route = createFileRoute("/dashboard/")({
  ssr: false,
  component: DashboardRedirect,
});
