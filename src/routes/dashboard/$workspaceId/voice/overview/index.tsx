import { createFileRoute } from "@tanstack/react-router";
import VoiceOverview from "@/pages/dashboard/voice/VoiceOverview";

export const Route = createFileRoute("/dashboard/$workspaceId/voice/overview/")({
  ssr: false,
  component: VoiceOverview,
});
