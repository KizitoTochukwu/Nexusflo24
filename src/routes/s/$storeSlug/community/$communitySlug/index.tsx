import { createFileRoute } from "@tanstack/react-router";
import StorefrontCommunity from "@/pages/storefront/StorefrontCommunity";

export const Route = createFileRoute("/s/$storeSlug/community/$communitySlug/")({
  ssr: false,
  component: StorefrontCommunity,
});
