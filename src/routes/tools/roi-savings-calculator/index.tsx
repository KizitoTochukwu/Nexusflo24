import { createFileRoute } from "@tanstack/react-router";
import RoiSavingsCalculator from "@/pages/tools/RoiSavingsCalculator";

export const Route = createFileRoute("/tools/roi-savings-calculator/")({
  component: RoiSavingsCalculator,
});
