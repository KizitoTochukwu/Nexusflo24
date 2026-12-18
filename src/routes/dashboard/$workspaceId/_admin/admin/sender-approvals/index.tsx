import { createFileRoute } from "@tanstack/react-router";
import AdminSenderApprovals from "@/pages/admin/communication/AdminSenderApprovals";

export const Route = createFileRoute("/dashboard/$workspaceId/_admin/admin/sender-approvals/")({
  ssr: false,
  component: AdminSenderApprovals,
});
