import { createFileRoute } from "@tanstack/react-router";
import CommerceCustomers from "@/pages/dashboard/commerce/CommerceCustomers";

export const Route = createFileRoute("/dashboard/$workspaceId/commerce/customers/")({
  ssr: false,
  component: CommerceCustomers,
});
