import { createFileRoute } from "@tanstack/react-router";
import { Navigate, useParams } from "@/lib/router-compat";

// Was a route-relative <Navigate to="contacts" replace /> in the React Router config.
function RedirectRoute() {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  return <Navigate to={`/dashboard/${workspaceId}/crm/contacts`} replace />;
}

export const Route = createFileRoute("/dashboard/$workspaceId/crm/")({
  ssr: false,
  component: RedirectRoute,
});
