import { createFileRoute } from "@tanstack/react-router";
import CommerceStorefront from "@/pages/dashboard/commerce/CommerceStorefront";

export const Route = createFileRoute("/dashboard/$workspaceId/commerce/storefront/")({
  ssr: false,
  component: CommerceStorefront,
});
