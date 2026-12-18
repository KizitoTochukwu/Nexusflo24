import { createFileRoute } from "@tanstack/react-router";
import StoreSuccess from "@/pages/store/StoreSuccess";

export const Route = createFileRoute("/automations/success/")({
  ssr: false,
  component: StoreSuccess,
});
