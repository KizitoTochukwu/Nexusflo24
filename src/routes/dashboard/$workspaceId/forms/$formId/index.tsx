import { createFileRoute } from "@tanstack/react-router";
import FormBuilder from "@/pages/dashboard/FormBuilder";

export const Route = createFileRoute("/dashboard/$workspaceId/forms/$formId/")({
  ssr: false,
  component: FormBuilder,
});
