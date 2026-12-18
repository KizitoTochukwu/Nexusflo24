import { createFileRoute } from "@tanstack/react-router";
import RefundPolicy from "@/pages/legal/RefundPolicy";

export const Route = createFileRoute("/refund-policy/")({
  component: RefundPolicy,
});
