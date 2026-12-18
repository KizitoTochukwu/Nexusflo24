import { createFileRoute } from "@tanstack/react-router";
import AdminCommunicationOverview from "@/pages/admin/communication/AdminCommunicationOverview";

export const Route = createFileRoute("/dashboard/$workspaceId/_admin/admin/communication/")({
  ssr: false,
  component: AdminCommunicationOverview,
});
