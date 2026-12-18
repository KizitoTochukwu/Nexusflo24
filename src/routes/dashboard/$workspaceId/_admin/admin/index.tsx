import { createFileRoute } from "@tanstack/react-router";
import AdminDashboard from "@/pages/admin/AdminDashboard";

export const Route = createFileRoute("/dashboard/$workspaceId/_admin/admin/")({
  ssr: false,
  component: AdminDashboard,
});
