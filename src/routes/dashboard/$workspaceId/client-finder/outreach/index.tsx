import { createFileRoute } from "@tanstack/react-router";
import CfOutreach from "@/pages/dashboard/client-finder/CfOutreach";

export const Route = createFileRoute("/dashboard/$workspaceId/client-finder/outreach/")({
  ssr: false,
  component: CfOutreach,
});
