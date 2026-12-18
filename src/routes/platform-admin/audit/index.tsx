import { createFileRoute } from "@tanstack/react-router";
import PlatformAudit from "@/pages/platform-admin/PlatformAudit";

export const Route = createFileRoute("/platform-admin/audit/")({
  ssr: false,
  component: PlatformAudit,
});
