import { createFileRoute } from "@tanstack/react-router";
import CommerceSettings from "@/pages/dashboard/commerce/CommerceSettings";

export const Route = createFileRoute("/dashboard/$workspaceId/commerce/settings/")({
  ssr: false,
  component: CommerceSettings,
});
