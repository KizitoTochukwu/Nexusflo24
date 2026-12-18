import { createFileRoute } from "@tanstack/react-router";
import DataProcessingAddendum from "@/pages/legal/DataProcessingAddendum";

export const Route = createFileRoute("/data-processing-addendum/")({
  component: DataProcessingAddendum,
});
