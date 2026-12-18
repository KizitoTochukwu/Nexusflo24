import { createFileRoute } from "@tanstack/react-router";
import StoreCategory from "@/pages/store/StoreCategory";

export const Route = createFileRoute("/automations/category/$category/")({
  component: StoreCategory,
});
