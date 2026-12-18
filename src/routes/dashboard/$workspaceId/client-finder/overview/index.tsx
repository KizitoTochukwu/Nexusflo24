import { createFileRoute } from "@tanstack/react-router";
import CfOverview from "@/pages/dashboard/client-finder/CfOverview";

export const Route = createFileRoute("/dashboard/$workspaceId/client-finder/overview/")({
  ssr: false,
  component: CfOverview,
});
