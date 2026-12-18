import { createFileRoute } from "@tanstack/react-router";
import PlatformCommunications from "@/pages/platform-admin/PlatformCommunications";

export const Route = createFileRoute("/platform-admin/communications/")({
  ssr: false,
  component: PlatformCommunications,
});
