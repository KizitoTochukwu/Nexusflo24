import { createFileRoute } from "@tanstack/react-router";
import { Navigate } from "@/lib/router-compat";

export const Route = createFileRoute("/dashboard/$workspaceId/_admin/admin/store-orders/")({
  ssr: false,
  component: () => <Navigate to="/platform-admin/fulfilment" replace />,
});
