import { createFileRoute } from "@tanstack/react-router";
import PlatformWorkspaces from "@/pages/platform-admin/PlatformWorkspaces";

export const Route = createFileRoute("/platform-admin/workspaces/")({
  ssr: false,
  component: PlatformWorkspaces,
});
