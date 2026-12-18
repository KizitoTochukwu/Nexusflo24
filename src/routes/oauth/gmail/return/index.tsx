import { createFileRoute } from "@tanstack/react-router";
import GmailReturn from "@/pages/oauth/GmailReturn";

export const Route = createFileRoute("/oauth/gmail/return/")({
  ssr: false,
  component: GmailReturn,
});
