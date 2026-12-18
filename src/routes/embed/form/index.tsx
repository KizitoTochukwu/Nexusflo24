import { createFileRoute } from "@tanstack/react-router";
import EmbedForm from "@/pages/EmbedForm";

export const Route = createFileRoute("/embed/form/")({
  ssr: false,
  component: EmbedForm,
});
