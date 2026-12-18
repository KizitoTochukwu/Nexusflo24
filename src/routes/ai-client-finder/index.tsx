import { createFileRoute } from "@tanstack/react-router";
import AiClientFinder from "@/pages/AiClientFinder";

export const Route = createFileRoute("/ai-client-finder/")({
  component: AiClientFinder,
});
