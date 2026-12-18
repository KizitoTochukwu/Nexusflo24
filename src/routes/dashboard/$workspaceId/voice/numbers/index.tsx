import { createFileRoute } from "@tanstack/react-router";
import VoiceNumbers from "@/pages/dashboard/voice/VoiceNumbers";

export const Route = createFileRoute("/dashboard/$workspaceId/voice/numbers/")({
  ssr: false,
  component: VoiceNumbers,
});
