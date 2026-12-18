import { createFileRoute } from "@tanstack/react-router";
import AdminGuard from "@/components/admin/AdminGuard";

export const Route = createFileRoute("/dashboard/$workspaceId/_admin")({
  ssr: false,
  component: () => <AdminGuard />,
});
