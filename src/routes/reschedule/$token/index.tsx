import { createFileRoute } from "@tanstack/react-router";
import RescheduleBooking from "@/pages/RescheduleBooking";

export const Route = createFileRoute("/reschedule/$token/")({
  ssr: false,
  component: RescheduleBooking,
});
