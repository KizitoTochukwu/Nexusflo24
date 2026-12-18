import { createFileRoute } from "@tanstack/react-router";
import CfOffers from "@/pages/dashboard/client-finder/CfOffers";

export const Route = createFileRoute("/dashboard/$workspaceId/client-finder/offers/")({
  ssr: false,
  component: CfOffers,
});
