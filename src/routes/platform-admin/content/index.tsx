import { createFileRoute } from "@tanstack/react-router";
import PlatformContent from "@/pages/platform-admin/PlatformContent";

export const Route = createFileRoute("/platform-admin/content/")({
  ssr: false,
  component: PlatformContent,
});
