import { createFileRoute } from "@tanstack/react-router";
import CommerceOrders from "@/pages/dashboard/commerce/CommerceOrders";

export const Route = createFileRoute("/dashboard/$workspaceId/commerce/orders/")({
  ssr: false,
  component: CommerceOrders,
});
