import { createFileRoute } from "@tanstack/react-router";
import CommerceProducts from "@/pages/dashboard/commerce/CommerceProducts";

export const Route = createFileRoute("/dashboard/$workspaceId/commerce/products/")({
  ssr: false,
  component: CommerceProducts,
});
