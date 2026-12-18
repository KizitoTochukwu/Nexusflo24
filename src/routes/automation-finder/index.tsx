import { createFileRoute } from "@tanstack/react-router";
import AutomationFinder from "@/pages/store/AutomationFinder";

export const Route = createFileRoute("/automation-finder/")({
  component: AutomationFinder,
});
