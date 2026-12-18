import { createFileRoute } from "@tanstack/react-router";
import StorefrontOrder from "@/pages/storefront/StorefrontOrder";

export const Route = createFileRoute("/s/$storeSlug/order/$orderId/")({
  ssr: false,
  component: StorefrontOrder,
});
