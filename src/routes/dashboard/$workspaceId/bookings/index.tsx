import { createFileRoute } from "@tanstack/react-router";
import BookingsOverview from "@/pages/dashboard/bookings/BookingsOverview";

export const Route = createFileRoute("/dashboard/$workspaceId/bookings/")({
  ssr: false,
  component: BookingsOverview,
});
