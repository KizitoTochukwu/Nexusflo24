import { createFileRoute } from "@tanstack/react-router";
import SecurityPage from "@/pages/legal/Security";

export const Route = createFileRoute("/security/")({
  component: SecurityPage,
});
