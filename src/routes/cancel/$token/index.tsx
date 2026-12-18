import { createFileRoute } from "@tanstack/react-router";
import CancelBooking from "@/pages/CancelBooking";

export const Route = createFileRoute("/cancel/$token/")({
  ssr: false,
  component: CancelBooking,
});
