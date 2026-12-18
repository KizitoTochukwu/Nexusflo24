import { createFileRoute } from "@tanstack/react-router";
import BookingsCalendar from "@/pages/dashboard/bookings/BookingsCalendar";

export const Route = createFileRoute("/dashboard/$workspaceId/bookings/calendar/")({
  ssr: false,
  component: BookingsCalendar,
});
