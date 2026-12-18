import { createFileRoute } from "@tanstack/react-router";
import VoiceAssistantEditor from "@/pages/dashboard/voice/VoiceAssistantEditor";

export const Route = createFileRoute("/dashboard/$workspaceId/voice/assistants/$assistantId/")({
  ssr: false,
  component: VoiceAssistantEditor,
});
