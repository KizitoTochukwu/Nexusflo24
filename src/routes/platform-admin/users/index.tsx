import { createFileRoute } from "@tanstack/react-router";
import PlatformUsers from "@/pages/platform-admin/PlatformUsers";

export const Route = createFileRoute("/platform-admin/users/")({
  ssr: false,
  component: PlatformUsers,
});
