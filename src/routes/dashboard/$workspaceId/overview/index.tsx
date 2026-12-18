import { createFileRoute } from "@tanstack/react-router";
import Dashboard from "@/pages/Dashboard";

export const Route = createFileRoute("/dashboard/$workspaceId/overview/")({
  ssr: false,
  component: Dashboard,
});
