import { createFileRoute } from "@tanstack/react-router";
import ContactProfile from "@/pages/dashboard/crm/ContactProfile";

export const Route = createFileRoute("/dashboard/$workspaceId/_crm/crm/contacts/$contactId/")({
  ssr: false,
  component: ContactProfile,
});
