import { createFileRoute } from "@tanstack/react-router";
import PlatformSubscriptions from "@/pages/platform-admin/PlatformSubscriptions";

export const Route = createFileRoute("/platform-admin/subscriptions/")({
  ssr: false,
  component: PlatformSubscriptions,
});
