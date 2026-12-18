import { createFileRoute } from "@tanstack/react-router";
import HowConvert from "@/pages/HowConvert";

export const Route = createFileRoute("/how-it-works/convert/")({
  component: HowConvert,
});
