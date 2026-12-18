import { createFileRoute } from "@tanstack/react-router";
import CommerceOverview from "@/pages/dashboard/commerce/CommerceOverview";

export const Route = createFileRoute("/dashboard/$workspaceId/commerce/overview/")({
  ssr: false,
  component: CommerceOverview,
});
