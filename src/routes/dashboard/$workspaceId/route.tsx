import { createFileRoute } from "@tanstack/react-router";
import WorkspaceGuard from "@/components/auth/WorkspaceGuard";

export const Route = createFileRoute("/dashboard/$workspaceId")({
  ssr: false,
  component: () => <WorkspaceGuard />,
});
