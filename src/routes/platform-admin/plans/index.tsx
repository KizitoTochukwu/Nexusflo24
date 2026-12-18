import { createFileRoute } from "@tanstack/react-router";
import PlatformPlans from "@/pages/platform-admin/PlatformPlans";

export const Route = createFileRoute("/platform-admin/plans/")({
  ssr: false,
  component: PlatformPlans,
});
