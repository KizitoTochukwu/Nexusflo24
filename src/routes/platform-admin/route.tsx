import { createFileRoute } from "@tanstack/react-router";
import PlatformAdminLayout from "@/components/platform-admin/PlatformAdminLayout";

export const Route = createFileRoute("/platform-admin")({
  ssr: false,
  component: () => <PlatformAdminLayout />,
});
