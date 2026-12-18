import { createFileRoute } from "@tanstack/react-router";
import StorefrontProduct from "@/pages/storefront/StorefrontProduct";

export const Route = createFileRoute("/s/$storeSlug/p/$productSlug/")({
  ssr: false,
  component: StorefrontProduct,
});
