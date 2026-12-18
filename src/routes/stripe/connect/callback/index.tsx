import { createFileRoute } from "@tanstack/react-router";
import StripeConnectCallback from "@/pages/callback/StripeConnectCallback";

export const Route = createFileRoute("/stripe/connect/callback/")({
  ssr: false,
  component: StripeConnectCallback,
});
