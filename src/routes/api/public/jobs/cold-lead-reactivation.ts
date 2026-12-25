import { createFileRoute } from "@tanstack/react-router";
import { forwardScheduledJob } from "@/lib/scheduled-job-forward.server";

export const Route = createFileRoute("/api/public/jobs/cold-lead-reactivation")({
  server: {
    handlers: {
      POST: async ({ request }) => forwardScheduledJob(request, "cold-lead-reactivation"),
    },
  },
});
