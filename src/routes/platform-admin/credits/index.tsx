import { createFileRoute } from "@tanstack/react-router";
import PlatformCredits from "@/pages/platform-admin/PlatformCredits";

export const Route = createFileRoute("/platform-admin/credits/")({
  ssr: false,
  component: PlatformCredits,
});
