import { createFileRoute } from "@tanstack/react-router";
import BookingsTypes from "@/pages/dashboard/bookings/BookingsTypes";

export const Route = createFileRoute("/dashboard/$workspaceId/bookings/types/")({
  ssr: false,
  component: BookingsTypes,
});
