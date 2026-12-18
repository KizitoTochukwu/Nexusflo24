import { createFileRoute } from "@tanstack/react-router";
import MyAutomations from "@/pages/dashboard/store/MyAutomations";

export const Route = createFileRoute("/dashboard/$workspaceId/my-automations/")({
  ssr: false,
  component: MyAutomations,
});
