import { createFileRoute } from "@tanstack/react-router";
import VoiceSettings from "@/pages/dashboard/voice/VoiceSettings";

export const Route = createFileRoute("/dashboard/$workspaceId/voice/settings/")({
  ssr: false,
  component: VoiceSettings,
});
