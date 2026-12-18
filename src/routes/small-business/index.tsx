import { createFileRoute } from "@tanstack/react-router";
import SmallBusiness from "@/pages/sectors/SmallBusiness";

export const Route = createFileRoute("/small-business/")({
  component: SmallBusiness,
});
