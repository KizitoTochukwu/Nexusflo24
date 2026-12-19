import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiError, apiGet, apiHandlers, apiPatch, withoutUndefined } from "@/lib/api-route";
import { CONTACT_COLUMNS, ContactFields, MobileContact, toMobileContact } from "@/lib/api-schemas/mobile-contact";
import { logMobileActivity, logMobileAudit } from "@/lib/mobile-crm.server";

const iso = (value: string | null) => (value ? new Date(value).toISOString() : null);

const Detail = z.object({
  contact: MobileContact.extend({
    jobTitle: z.string().nullable(),
    firstName: z.string().nullable(),
    lastName: z.string().nullable(),
    notes: z.string().nullable(),
    tags: z.array(z.string()),
  }),
  timeline: z.array(
    z.object({
      id: z.uuid(),
      type: z.string(),
      title: z.string(),
      description: z.string().nullable(),
      at: z.iso.datetime({ offset: true }),
    }),
  ),
  deals: z.array(z.object({ id: z.uuid(), name: z.string(), amount: z.number(), currency: z.string(), status: z.string() })),
  tasks: z.array(z.object({ id: z.uuid(), title: z.string(), dueAt: z.iso.datetime({ offset: true }).nullable() })),
});

const DETAIL_COLUMNS = `${CONTACT_COLUMNS}, job_title, notes, tags, workspace_id` as const;

export const Route = createFileRoute("/api/public/mobile/contacts/$id")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileContact",
        summary: "One contact with its recent timeline, deals and open tasks",
        input: z.object({ id: z.uuid() }),
        output: Detail,
        handler: async ({ input, supabase }) => {
          const contact = await supabase.from("contacts").select(DETAIL_COLUMNS).eq("id", input.id).maybeSingle();
          if (contact.error) throw contact.error;
          if (!contact.data) throw apiError(404, "Contact not found");
          const [timeline, deals, tasks] = await Promise.all([
            supabase
              .from("crm_activities")
              .select("id, activity_type, title, description, occurred_at")
              .eq("record_type", "contact")
              .eq("record_id", input.id)
              .order("occurred_at", { ascending: false })
              .order("id")
              .limit(40),
            supabase
              .from("crm_deals")
              .select("id, name, amount, currency, status")
              .eq("contact_id", input.id)
              .order("created_at", { ascending: false })
              .limit(20),
            supabase
              .from("crm_tasks")
              .select("id, title, due_date, status")
              .eq("contact_id", input.id)
              .is("completed_at", null)
              .order("due_date", { ascending: true, nullsFirst: false })
              .limit(20),
          ]);
          if (timeline.error) throw timeline.error;
          if (deals.error) throw deals.error;
          if (tasks.error) throw tasks.error;
          const c = contact.data;
          return {
            contact: {
              ...toMobileContact(c),
              jobTitle: c.job_title,
              firstName: c.first_name,
              lastName: c.last_name,
              notes: c.notes,
              tags: c.tags ?? [],
            },
            timeline: timeline.data.map((a) => ({
              id: a.id,
              type: a.activity_type,
              title: a.title || a.activity_type.replace(/_/g, " "),
              description: a.description,
              at: iso(a.occurred_at) ?? new Date(0).toISOString(),
            })),
            deals: deals.data.map((d) => ({
              id: d.id,
              name: d.name,
              amount: Number(d.amount ?? 0),
              currency: d.currency ?? "GBP",
              status: d.status ?? "open",
            })),
            tasks: tasks.data
              .filter((t) => t.status !== "cancelled")
              .map((t) => ({ id: t.id, title: t.title, dueAt: iso(t.due_date) })),
          };
        },
      }),
      apiPatch({
        name: "updateMobileContact",
        summary: "Change a contact's name, email, phone or company",
        input: z.object({ id: z.uuid(), ...ContactFields }),
        output: MobileContact,
        handler: async ({ input, supabase, userId }) => {
          // A field left out keeps its value; one sent blank is cleared.
          const blank = (value: string | undefined) => (value === undefined ? undefined : value || null);
          const email = blank(input.email?.toLowerCase());
          if (email && !z.email().safeParse(email).success) throw apiError(400, "That email address doesn't look right");
          const before = await supabase.from("contacts").select(DETAIL_COLUMNS).eq("id", input.id).maybeSingle();
          if (before.error) throw before.error;
          if (!before.data) throw apiError(404, "Contact not found");
          const { data, error } = await supabase
            .from("contacts")
            .update(
              withoutUndefined({
                first_name: input.firstName,
                last_name: blank(input.lastName),
                // Rebuilt by the database from the two name parts.
                full_name: null,
                email,
                phone: blank(input.phone),
                company_name: blank(input.company),
              }),
            )
            .eq("id", input.id)
            .select(CONTACT_COLUMNS)
            .maybeSingle();
          if (error) throw error;
          if (!data) throw apiError(403, "You can't edit this contact");
          await logMobileActivity(supabase, {
            workspaceId: before.data.workspace_id,
            recordType: "contact",
            recordId: data.id,
            activityType: "contact_updated",
            title: "Contact updated",
            userId,
          });
          await logMobileAudit(supabase, {
            workspaceId: before.data.workspace_id,
            recordType: "contact",
            recordId: data.id,
            action: "update",
            userId,
            before: before.data,
            after: data,
          });
          return toMobileContact(data);
        },
      }),
    ),
  },
});
