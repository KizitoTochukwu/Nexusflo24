import { createFileRoute } from "@tanstack/react-router";
import VoiceKnowledge from "@/pages/dashboard/voice/VoiceKnowledge";

export const Route = createFileRoute("/dashboard/$workspaceId/voice/knowledge/")({
  ssr: false,
  component: VoiceKnowledge,
});
