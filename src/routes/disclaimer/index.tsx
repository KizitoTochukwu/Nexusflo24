import { createFileRoute } from "@tanstack/react-router";
import Disclaimer from "@/pages/legal/Disclaimer";

export const Route = createFileRoute("/disclaimer/")({
  component: Disclaimer,
});
