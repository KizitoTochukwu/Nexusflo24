import { createFileRoute } from "@tanstack/react-router";
import StoreProductDetail from "@/pages/store/StoreProductDetail";

export const Route = createFileRoute("/automations/$slug/")({
  component: StoreProductDetail,
});
