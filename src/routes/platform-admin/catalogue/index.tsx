import { createFileRoute } from "@tanstack/react-router";
import PlatformCatalogue from "@/pages/platform-admin/PlatformCatalogue";

export const Route = createFileRoute("/platform-admin/catalogue/")({
  ssr: false,
  component: PlatformCatalogue,
});
