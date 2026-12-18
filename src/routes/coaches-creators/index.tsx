import { createFileRoute } from "@tanstack/react-router";
import CoachesCreators from "@/pages/sectors/CoachesCreators";

export const Route = createFileRoute("/coaches-creators/")({
  component: CoachesCreators,
});
