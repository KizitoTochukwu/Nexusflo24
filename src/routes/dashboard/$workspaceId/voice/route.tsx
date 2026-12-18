import { createFileRoute } from "@tanstack/react-router";
import VoiceWorkspaceLayout from "@/components/voice/VoiceWorkspaceLayout";

export const Route = createFileRoute("/dashboard/$workspaceId/voice")({
  ssr: false,
  component: VoiceWorkspaceLayout,
});
