import { createFileRoute } from "@tanstack/react-router";
import PlatformAcademy from "@/pages/platform-admin/PlatformAcademy";

export const Route = createFileRoute("/platform-admin/academy/")({
  ssr: false,
  component: PlatformAcademy,
});
