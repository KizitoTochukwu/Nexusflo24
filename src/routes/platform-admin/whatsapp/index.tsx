import { createFileRoute } from "@tanstack/react-router";
import PlatformWhatsApp from "@/pages/platform-admin/PlatformWhatsApp";

export const Route = createFileRoute("/platform-admin/whatsapp/")({
  ssr: false,
  component: PlatformWhatsApp,
});
