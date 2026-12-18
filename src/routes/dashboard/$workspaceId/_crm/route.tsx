import { createFileRoute } from "@tanstack/react-router";
import CrmWorkspaceLayout from "@/components/crm/CrmWorkspaceLayout";

export const Route = createFileRoute("/dashboard/$workspaceId/_crm")({
  ssr: false,
  component: CrmWorkspaceLayout,
});
