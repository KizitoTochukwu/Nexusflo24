import { createFileRoute } from "@tanstack/react-router";
import PlatformStaff from "@/pages/platform-admin/PlatformStaff";

export const Route = createFileRoute("/platform-admin/staff/")({
  ssr: false,
  component: PlatformStaff,
});
