import { createFileRoute } from "@tanstack/react-router";
import StoreCatalogue from "@/pages/store/StoreCatalogue";

export const Route = createFileRoute("/automations/all/")({
  component: StoreCatalogue,
});
