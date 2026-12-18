import { createFileRoute } from "@tanstack/react-router";
import StorefrontCommunities from "@/pages/storefront/StorefrontCommunities";

export const Route = createFileRoute("/s/$storeSlug/community/")({
  ssr: false,
  component: StorefrontCommunities,
});
