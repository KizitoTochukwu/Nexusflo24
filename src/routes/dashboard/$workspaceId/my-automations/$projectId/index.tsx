import { createFileRoute } from "@tanstack/react-router";
import StoreProjectDetail from "@/pages/dashboard/store/StoreProjectDetail";

export const Route = createFileRoute("/dashboard/$workspaceId/my-automations/$projectId/")({
  ssr: false,
  component: StoreProjectDetail,
});
