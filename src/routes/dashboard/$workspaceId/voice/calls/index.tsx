import { createFileRoute } from "@tanstack/react-router";
import VoiceCalls from "@/pages/dashboard/voice/VoiceCalls";

export const Route = createFileRoute("/dashboard/$workspaceId/voice/calls/")({
  ssr: false,
  component: VoiceCalls,
});
