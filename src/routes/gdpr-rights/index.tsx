import { createFileRoute } from "@tanstack/react-router";
import GdprRights from "@/pages/legal/GdprRights";

export const Route = createFileRoute("/gdpr-rights/")({
  component: GdprRights,
});
