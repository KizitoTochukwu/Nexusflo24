import { createFileRoute } from "@tanstack/react-router";
import StripeConnectCallback from "@/pages/callback/StripeConnectCallback";

export const Route = createFileRoute("/callback/stripe-connect/")({
  ssr: false,
  component: StripeConnectCallback,
});
