import { createFileRoute } from "@tanstack/react-router";
import WorkflowEditor from "@/pages/dashboard/WorkflowEditor";

export const Route = createFileRoute("/dashboard/$workspaceId/_admin/workflows/new/")({
  ssr: false,
  component: WorkflowEditor,
});
