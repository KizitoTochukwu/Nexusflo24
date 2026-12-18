import { createFileRoute } from "@tanstack/react-router";
import AdminSmartActions from "@/pages/admin/AdminSmartActions";

export const Route = createFileRoute("/dashboard/$workspaceId/_admin/admin/smart-actions/")({
  ssr: false,
  component: AdminSmartActions,
});
