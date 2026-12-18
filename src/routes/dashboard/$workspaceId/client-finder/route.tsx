import { createFileRoute } from "@tanstack/react-router";
import ClientFinderLayout from "@/components/client-finder/ClientFinderLayout";

export const Route = createFileRoute("/dashboard/$workspaceId/client-finder")({
  ssr: false,
  component: ClientFinderLayout,
});
