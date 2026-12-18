import { createFileRoute } from "@tanstack/react-router";
import HowNurture from "@/pages/HowNurture";

export const Route = createFileRoute("/how-it-works/nurture/")({
  component: HowNurture,
});
