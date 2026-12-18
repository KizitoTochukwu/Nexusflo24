import { createFileRoute } from "@tanstack/react-router";
import StorefrontCheckout from "@/pages/storefront/StorefrontCheckout";

export const Route = createFileRoute("/s/$storeSlug/checkout/")({
  ssr: false,
  component: StorefrontCheckout,
});
