import { createFileRoute } from "@tanstack/react-router";
import StorefrontHome from "@/pages/storefront/StorefrontHome";

export const Route = createFileRoute("/s/$storeSlug/")({
  ssr: false,
  component: StorefrontHome,
});
