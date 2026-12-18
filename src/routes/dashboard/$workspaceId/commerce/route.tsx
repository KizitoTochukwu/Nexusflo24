import { createFileRoute } from "@tanstack/react-router";
import CommerceLayout from "@/components/commerce/CommerceLayout";

export const Route = createFileRoute("/dashboard/$workspaceId/commerce")({
  ssr: false,
  component: CommerceLayout,
});
