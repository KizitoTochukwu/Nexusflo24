import { createFileRoute } from "@tanstack/react-router";
import CfProspects from "@/pages/dashboard/client-finder/CfProspects";

export const Route = createFileRoute("/dashboard/$workspaceId/client-finder/prospects/")({
  ssr: false,
  component: CfProspects,
});
