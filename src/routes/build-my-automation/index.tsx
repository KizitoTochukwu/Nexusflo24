import { createFileRoute } from "@tanstack/react-router";
import BuildMyAutomation from "@/pages/store/BuildMyAutomation";

export const Route = createFileRoute("/build-my-automation/")({
  component: BuildMyAutomation,
});
