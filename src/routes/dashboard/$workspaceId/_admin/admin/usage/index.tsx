import { createFileRoute } from "@tanstack/react-router";
import AdminUsage from "@/pages/admin/communication/AdminUsage";

export const Route = createFileRoute("/dashboard/$workspaceId/_admin/admin/usage/")({
  ssr: false,
  component: AdminUsage,
});
