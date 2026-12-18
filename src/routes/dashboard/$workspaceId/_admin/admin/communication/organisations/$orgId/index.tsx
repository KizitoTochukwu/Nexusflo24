import { createFileRoute } from "@tanstack/react-router";
import AdminOrgDetail from "@/pages/admin/communication/AdminOrgDetail";

export const Route = createFileRoute("/dashboard/$workspaceId/_admin/admin/communication/organisations/$orgId/")({
  ssr: false,
  component: AdminOrgDetail,
});
