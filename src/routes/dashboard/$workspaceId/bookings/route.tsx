import { createFileRoute } from "@tanstack/react-router";
import BookingsWorkspaceLayout from "@/components/bookings/BookingsWorkspaceLayout";

export const Route = createFileRoute("/dashboard/$workspaceId/bookings")({
  ssr: false,
  component: BookingsWorkspaceLayout,
});
