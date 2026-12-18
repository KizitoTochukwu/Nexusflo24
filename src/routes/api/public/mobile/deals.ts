import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiGet, apiHandlers } from "@/lib/api-route";

const Output = z.object({
  pipelineName: z.string().nullable(),
  stages: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      kind: z.enum(["open", "won", "lost"]),
      deals: z.array(
        z.object({
          id: z.uuid(),
          name: z.string(),
          amount: z.number(),
          currency: z.string(),
          contactName: z.string().nullable(),
        }),
      ),
    }),
  ),
});

export const Route = createFileRoute("/api/public/mobile/deals")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobilePipeline",
        summary: "The workspace's default pipeline with its stages and deals",
        input: z.object({ workspaceId: z.uuid() }),
        output: Output,
        handler: async ({ input, supabase }) => {
          const pipeline = await supabase
            .from("crm_pipelines")
            .select("id, name")
            .eq("workspace_id", input.workspaceId)
            .order("is_default", { ascending: false })
            .order("position")
            .limit(1)
            .maybeSingle();
          if (pipeline.error) throw pipeline.error;
          if (!pipeline.data) return { pipelineName: null, stages: [] };

          const [stages, deals] = await Promise.all([
            supabase
              .from("crm_pipeline_stages")
              .select("id, name, stage_type, position")
              .eq("pipeline_id", pipeline.data.id)
              .order("position"),
            supabase
              .from("crm_deals")
              .select("id, name, amount, currency, stage_id, contact_id, position")
              .eq("pipeline_id", pipeline.data.id)
              .order("position")
              .order("id")
              .limit(500),
          ]);
          if (stages.error) throw stages.error;
          if (deals.error) throw deals.error;

          const contactIds = [...new Set(deals.data.map((d) => d.contact_id).filter((id): id is string => !!id))];
          const contacts = contactIds.length
            ? await supabase.from("contacts").select("id, full_name").in("id", contactIds)
            : { data: [], error: null };
          if (contacts.error) throw contacts.error;
          const names = new Map((contacts.data ?? []).map((c) => [c.id, c.full_name]));

          return {
            pipelineName: pipeline.data.name,
            stages: stages.data.map((s) => ({
              id: s.id,
              name: s.name,
              kind: s.stage_type === "won" ? ("won" as const) : s.stage_type === "lost" ? ("lost" as const) : ("open" as const),
              deals: deals.data
                .filter((d) => d.stage_id === s.id)
                .map((d) => ({
                  id: d.id,
                  name: d.name,
                  amount: Number(d.amount ?? 0),
                  currency: d.currency ?? "GBP",
                  contactName: d.contact_id ? (names.get(d.contact_id) ?? null) : null,
                })),
            })),
          };
        },
      }),
    ),
  },
});
