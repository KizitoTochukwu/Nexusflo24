import { createFileRoute } from "@tanstack/react-router";
import CommerceCommunity from "@/pages/dashboard/commerce/CommerceCommunity";

export const Route = createFileRoute("/dashboard/$workspaceId/commerce/community/")({
  ssr: false,
  component: CommerceCommunity,
});
