import { createFileRoute } from "@tanstack/react-router";
import { Navigate, useParams } from "@/lib/router-compat";

// Was a route-relative <Navigate to="overview" replace /> in the React Router config.
function RedirectRoute() {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  return <Navigate to={`/dashboard/${workspaceId}/client-finder/overview`} replace />;
}

export const Route = createFileRoute("/dashboard/$workspaceId/client-finder/$")({
  ssr: false,
  component: RedirectRoute,
});
