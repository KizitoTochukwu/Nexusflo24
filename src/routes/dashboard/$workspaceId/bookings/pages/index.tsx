import { createFileRoute } from "@tanstack/react-router";
import BookingsPages from "@/pages/dashboard/bookings/BookingsPages";

export const Route = createFileRoute("/dashboard/$workspaceId/bookings/pages/")({
  ssr: false,
  component: BookingsPages,
});
