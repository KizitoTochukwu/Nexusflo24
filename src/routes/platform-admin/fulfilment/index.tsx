import { createFileRoute } from "@tanstack/react-router";
import PlatformFulfilment from "@/pages/platform-admin/PlatformFulfilment";

export const Route = createFileRoute("/platform-admin/fulfilment/")({
  ssr: false,
  component: PlatformFulfilment,
});
