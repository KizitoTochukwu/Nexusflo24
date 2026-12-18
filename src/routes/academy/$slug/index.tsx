import { createFileRoute } from "@tanstack/react-router";
import AcademyCourse from "@/pages/AcademyCourse";

export const Route = createFileRoute("/academy/$slug/")({
  component: AcademyCourse,
});
