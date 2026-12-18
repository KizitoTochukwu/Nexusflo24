import { createFileRoute } from "@tanstack/react-router";
import MarketingAgencies from "@/pages/sectors/MarketingAgencies";

export const Route = createFileRoute("/marketing-agencies/")({
  component: MarketingAgencies,
});
