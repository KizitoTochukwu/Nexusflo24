import { createFileRoute } from "@tanstack/react-router";
import PlatformSupport from "@/pages/platform-admin/PlatformSupport";

export const Route = createFileRoute("/platform-admin/support/")({
  ssr: false,
  component: PlatformSupport,
});
