import { createFileRoute } from "@tanstack/react-router";
import { forwardScheduledJob } from "@/lib/scheduled-job-forward.server";

export const Route = createFileRoute("/api/public/jobs/process-scheduled-jobs")({
  server: {
    handlers: {
      POST: async ({ request }) => forwardScheduledJob(request, "process-scheduled-jobs"),
    },
  },
});
