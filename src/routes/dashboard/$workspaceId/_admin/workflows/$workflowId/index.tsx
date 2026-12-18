import { createFileRoute } from "@tanstack/react-router";
import WorkflowEditor from "@/pages/dashboard/WorkflowEditor";

export const Route = createFileRoute("/dashboard/$workspaceId/_admin/workflows/$workflowId/")({
  ssr: false,
  component: WorkflowEditor,
});
