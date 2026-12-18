import { createFileRoute } from "@tanstack/react-router";
import AdminPricing from "@/pages/admin/AdminPricing";

export const Route = createFileRoute("/dashboard/$workspaceId/_admin/admin/pricing/")({
  ssr: false,
  component: AdminPricing,
});
