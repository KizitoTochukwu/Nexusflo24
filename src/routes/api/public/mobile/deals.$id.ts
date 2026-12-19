import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiError, apiHandlers, apiPatch } from "@/lib/api-route";
import { logMobileActivity, logMobileAudit } from "@/lib/mobile-crm.server";

export const Route = createFileRoute("/api/public/mobile/deals/$id")({
  server: {
    handlers: apiHandlers(
      apiPatch({
        name: "moveMobileDeal",
        summary: "Move a deal to another stage of its pipeline",
        input: z.object({ id: z.uuid(), stageId: z.uuid() }),
        output: z.object({ id: z.uuid(), stageId: z.uuid(), status: z.enum(["open", "won", "lost"]) }),
        handler: async ({ input, supabase, userId }) => {
          const before = await supabase.from("crm_deals").select("*").eq("id", input.id).maybeSingle();
          if (before.error) throw before.error;
          if (!before.data) throw apiError(404, "Deal not found");
          const stage = await supabase
            .from("crm_pipeline_stages")
            .select("id, name, stage_type, probability, pipeline_id")
            .eq("id", input.stageId)
            .maybeSingle();
          if (stage.error) throw stage.error;
          // A stage from another pipeline would strand the deal off its board.
          if (!stage.data || stage.data.pipeline_id !== before.data.pipeline_id) throw apiError(400, "That stage isn't in this deal's pipeline");
          const status: "open" | "won" | "lost" = stage.data.stage_type === "won" ? "won" : stage.data.stage_type === "lost" ? "lost" : "open";
          if (before.data.stage_id === input.stageId) return { id: input.id, stageId: input.stageId, status };

          // The same change the web board makes when a card is dropped on a stage.
          const { data, error } = await supabase
            .from("crm_deals")
            .update({
              stage_id: input.stageId,
              probability: stage.data.probability,
              status,
              closed_at: status === "open" ? null : new Date().toISOString(),
            })
            .eq("id", input.id)
            .select("*")
            .maybeSingle();
          if (error) throw error;
          if (!data) throw apiError(403, "You can't move this deal");
          await logMobileActivity(supabase, {
            workspaceId: data.workspace_id,
            recordType: "deal",
            recordId: data.id,
            activityType: "deal_stage_changed",
            title: "Deal moved stage",
            description: `Moved to ${stage.data.name}`,
            userId,
          });
          await logMobileAudit(supabase, {
            workspaceId: data.workspace_id,
            recordType: "deal",
            recordId: data.id,
            action: "update",
            userId,
            before: before.data,
            after: data,
          });
          return { id: data.id, stageId: input.stageId, status };
        },
      }),
    ),
  },
});
