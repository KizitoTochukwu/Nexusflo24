import { createFileRoute } from "@tanstack/react-router";
import PlatformSecurity from "@/pages/platform-admin/PlatformSecurity";

export const Route = createFileRoute("/platform-admin/security/")({
  ssr: false,
  component: PlatformSecurity,
});
