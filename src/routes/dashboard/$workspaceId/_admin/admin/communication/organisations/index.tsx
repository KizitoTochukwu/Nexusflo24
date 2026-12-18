import { createFileRoute } from "@tanstack/react-router";
import AdminOrganisations from "@/pages/admin/communication/AdminOrganisations";

export const Route = createFileRoute("/dashboard/$workspaceId/_admin/admin/communication/organisations/")({
  ssr: false,
  component: AdminOrganisations,
});
