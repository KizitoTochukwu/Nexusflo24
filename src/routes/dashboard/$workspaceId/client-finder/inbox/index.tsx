import { createFileRoute } from "@tanstack/react-router";
import CfInbox from "@/pages/dashboard/client-finder/CfInbox";

export const Route = createFileRoute("/dashboard/$workspaceId/client-finder/inbox/")({
  ssr: false,
  component: CfInbox,
});
