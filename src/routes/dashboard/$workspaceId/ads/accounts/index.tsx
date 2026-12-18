import { createFileRoute } from "@tanstack/react-router";
import AdsAccounts from "@/pages/dashboard/ads/AdsAccounts";

export const Route = createFileRoute("/dashboard/$workspaceId/ads/accounts/")({
  ssr: false,
  component: AdsAccounts,
});
