import { createFileRoute } from "@tanstack/react-router";
import AdminMessagesInbox from "@/pages/admin/communication/AdminMessagesInbox";

export const Route = createFileRoute("/dashboard/$workspaceId/_admin/admin/messages/")({
  ssr: false,
  component: AdminMessagesInbox,
});
