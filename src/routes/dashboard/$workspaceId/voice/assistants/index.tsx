import { createFileRoute } from "@tanstack/react-router";
import VoiceAssistants from "@/pages/dashboard/voice/VoiceAssistants";

export const Route = createFileRoute("/dashboard/$workspaceId/voice/assistants/")({
  ssr: false,
  component: VoiceAssistants,
});
