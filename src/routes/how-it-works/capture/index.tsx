import { createFileRoute } from "@tanstack/react-router";
import HowCapture from "@/pages/HowCapture";

export const Route = createFileRoute("/how-it-works/capture/")({
  component: HowCapture,
});
