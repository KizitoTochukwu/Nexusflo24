import { createFileRoute } from "@tanstack/react-router";
import CommerceAccess from "@/pages/dashboard/commerce/CommerceAccess";

export const Route = createFileRoute("/dashboard/$workspaceId/commerce/access/")({
  ssr: false,
  component: CommerceAccess,
});
