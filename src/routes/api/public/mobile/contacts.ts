import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiError, apiGet, apiHandlers, apiPost } from "@/lib/api-route";
import {
  CONTACT_COLUMNS,
  ContactFields,
  HOT_SCORE,
  MobileContact,
  Temperature,
  toMobileContact,
  WARM_SCORE,
} from "@/lib/api-schemas/mobile-contact";
import { logMobileActivity, logMobileAudit } from "@/lib/mobile-crm.server";

const PAGE = 30;
const HOT = HOT_SCORE;
const WARM = WARM_SCORE;
const Contact = MobileContact;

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
            .select(CONTACT_COLUMNS)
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
            contacts: page.map(toMobileContact),
            nextOffset: data.length > PAGE ? offset + PAGE : null,
          };
        },
      }),
      apiPost({
        name: "createMobileContact",
        summary: "Add a contact to a workspace's CRM",
        input: z.object({ workspaceId: z.uuid(), ...ContactFields }),
        output: MobileContact,
        handler: async ({ input, supabase, userId }) => {
          const email = input.email ? input.email.toLowerCase() : null;
          if (email && !z.email().safeParse(email).success) throw apiError(400, "That email address doesn't look right");
          if (!email && !input.phone) throw apiError(400, "Add an email or a phone number");
          const { data, error } = await supabase
            .from("contacts")
            .insert({
              workspace_id: input.workspaceId,
              first_name: input.firstName,
              last_name: input.lastName || null,
              email,
              phone: input.phone || null,
              company_name: input.company || null,
              source: "mobile_app",
              created_by: userId,
              owner_user_id: userId,
            })
            .select(CONTACT_COLUMNS)
            .single();
          // A duplicate email or phone reaches the phone as 409.
          if (error) throw error;
          await logMobileActivity(supabase, {
            workspaceId: input.workspaceId,
            recordType: "contact",
            recordId: data.id,
            activityType: "contact_created",
            title: "Contact created",
            description: data.full_name || data.email || "New contact",
            userId,
            externalEventId: `contact_created:${data.id}`,
          });
          await logMobileAudit(supabase, {
            workspaceId: input.workspaceId,
            recordType: "contact",
            recordId: data.id,
            action: "create",
            userId,
            after: data,
          });
          return toMobileContact(data);
        },
      }),
    ),
  },
});
