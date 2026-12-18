import { createFileRoute } from "@tanstack/react-router";
import AiReceptionist from "@/pages/AiReceptionist";

export const Route = createFileRoute("/ai-receptionist/")({
  component: AiReceptionist,
});
