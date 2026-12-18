import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiGet, apiHandlers } from "@/lib/api-route";

const PAGE = 30;
// The CRM's score bands (src/lib/crm/constants.ts).
const HOT = 60;
const WARM = 30;

const Temperature = z.enum(["hot", "warm", "cold"]);

const Contact = z.object({
  id: z.uuid(),
  name: z.string(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  company: z.string().nullable(),
  score: z.number(),
  temperature: Temperature,
  lastActivityAt: z.iso.datetime({ offset: true }).nullable(),
});

const band = (score: number): z.infer<typeof Temperature> => (score >= HOT ? "hot" : score >= WARM ? "warm" : "cold");
// Characters that would break out of a PostgREST or() filter.
const clean = (text: string) => text.replace(/[%,()*\\]/g, " ").trim();

export const Route = createFileRoute("/api/public/mobile/contacts")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobileContacts",
        summary: "One page of a workspace's contacts, newest activity first",
        input: z.object({
          workspaceId: z.uuid(),
          search: z.string().max(100).optional(),
          temperature: Temperature.optional(),
          offset: z.number().int().min(0).optional(),
        }),
        output: z.object({ contacts: z.array(Contact), nextOffset: z.number().nullable() }),
        handler: async ({ input, supabase }) => {
          const offset = input.offset ?? 0;
          let query = supabase
            .from("contacts")
            .select("id, full_name, first_name, last_name, email, phone, company_name, score, last_activity_at")
            .eq("workspace_id", input.workspaceId)
            .is("archived_at", null)
            .is("merged_into_id", null);
          const term = clean(input.search ?? "");
          if (term) {
            query = query.or(
              `full_name.ilike.%${term}%,email.ilike.%${term}%,phone.ilike.%${term}%,company_name.ilike.%${term}%`,
            );
          }
          if (input.temperature === "hot") query = query.gte("score", HOT);
          if (input.temperature === "warm") query = query.gte("score", WARM).lt("score", HOT);
          if (input.temperature === "cold") query = query.or(`score.lt.${WARM},score.is.null`);
          const { data, error } = await query
            .order("last_activity_at", { ascending: false, nullsFirst: false })
            .order("id")
            .range(offset, offset + PAGE);
          if (error) throw error;
          const page = data.slice(0, PAGE);
          return {
            contacts: page.map((c) => ({
              id: c.id,
              name: c.full_name || [c.first_name, c.last_name].filter(Boolean).join(" ") || c.email || c.phone || "Unnamed contact",
              email: c.email,
              phone: c.phone,
              company: c.company_name,
              score: c.score ?? 0,
              temperature: band(c.score ?? 0),
              lastActivityAt: c.last_activity_at ? new Date(c.last_activity_at).toISOString() : null,
            })),
            nextOffset: data.length > PAGE ? offset + PAGE : null,
          };
        },
      }),
    ),
  },
});
