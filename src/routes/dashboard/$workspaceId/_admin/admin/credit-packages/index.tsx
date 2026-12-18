import { createFileRoute } from "@tanstack/react-router";
import AdminCreditPackages from "@/pages/admin/communication/AdminCreditPackages";

export const Route = createFileRoute("/dashboard/$workspaceId/_admin/admin/credit-packages/")({
  ssr: false,
  component: AdminCreditPackages,
});
