import { createFileRoute } from "@tanstack/react-router";
import CfIdealCustomers from "@/pages/dashboard/client-finder/CfIdealCustomers";

export const Route = createFileRoute("/dashboard/$workspaceId/client-finder/ideal-customers/")({
  ssr: false,
  component: CfIdealCustomers,
});
