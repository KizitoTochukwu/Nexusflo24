import { createFileRoute } from "@tanstack/react-router";
import StorefrontAccount from "@/pages/storefront/StorefrontAccount";

export const Route = createFileRoute("/s/$storeSlug/account/")({
  ssr: false,
  component: StorefrontAccount,
});
