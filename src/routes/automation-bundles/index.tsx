import { createFileRoute } from "@tanstack/react-router";
import AutomationBundles from "@/pages/store/AutomationBundles";

export const Route = createFileRoute("/automation-bundles/")({
  component: AutomationBundles,
});
