import { createFileRoute } from "@tanstack/react-router";
import PublicForm from "@/pages/PublicForm";

export const Route = createFileRoute("/forms/$slug/")({
  ssr: false,
  component: PublicForm,
});
