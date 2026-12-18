import { createFileRoute } from "@tanstack/react-router";
import AntiSpamPolicy from "@/pages/legal/AntiSpamPolicy";

export const Route = createFileRoute("/anti-spam-policy/")({
  component: AntiSpamPolicy,
});
