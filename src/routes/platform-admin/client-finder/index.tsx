import { createFileRoute } from "@tanstack/react-router";
import PlatformClientFinder from "@/pages/platform-admin/PlatformClientFinder";

export const Route = createFileRoute("/platform-admin/client-finder/")({
  ssr: false,
  component: PlatformClientFinder,
});
