import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiGet, apiHandlers } from "@/lib/api-route";

const DAY = 86_400_000;
// The CRM's Hot band (src/lib/crm/constants.ts).
const HOT_SCORE = 60;

const Money = z.object({ amount: z.number(), currency: z.string() }).nullable();

const Output = z.object({
  newLeads: z.number(),
  followUpsDue: z.number(),
  bookingsToday: z.number(),
  unreadMessages: z.number(),
  // Null when there is nothing to total or the rows mix currencies.
  revenue30d: Money,
  adSpend30d: Money,
  leadsByDay: z.array(z.object({ day: z.iso.datetime({ offset: true }), count: z.number() })),
  missedCalls: z.array(
    z.object({ id: z.uuid(), fromNumber: z.string().nullable(), at: z.iso.datetime({ offset: true }) }),
  ),
  hotLeads: z.array(z.object({ id: z.uuid(), name: z.string(), score: z.number() })),
});

function singleCurrency(rows: { amount: number; currency: string | null }[]) {
  const currencies = new Set(rows.map((r) => r.currency ?? ""));
  const [currency] = [...currencies];
  if (currencies.size !== 1 || !currency) return null;
  return { amount: rows.reduce((sum, r) => sum + r.amount, 0), currency };
}

export const Route = createFileRoute("/api/public/mobile/overview")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileOverview",
        summary: "Today's figures and what needs attention in one workspace",
        input: z.object({
          workspaceId: z.uuid(),
          // Midnight today on the caller's phone.
          dayStart: z.iso.datetime({ offset: true }),
        }),
        output: Output,
        handler: async ({ input, supabase }) => {
          const ws = input.workspaceId;
          const start = new Date(input.dayStart).getTime();
          const at = (ms: number) => new Date(ms).toISOString();
          const days = Array.from({ length: 7 }, (_, i) => start - (6 - i) * DAY);

          const leadCount = (from: number, to: number) =>
            supabase
              .from("leads")
              .select("id", { count: "exact", head: true })
              .eq("workspace_id", ws)
              .gte("created_at", at(from))
              .lt("created_at", at(to));

          const [perDay, tasks, bookings, unread, won, campaigns, spend, calls, hot] = await Promise.all([
            Promise.all(days.map((d) => leadCount(d, d + DAY))),
            supabase
              .from("crm_tasks")
              .select("id", { count: "exact", head: true })
              .eq("workspace_id", ws)
              .neq("status", "done")
              .lt("due_date", at(start + DAY)),
            supabase
              .from("bookings")
              .select("id", { count: "exact", head: true })
              .eq("workspace_id", ws)
              .neq("status", "cancelled")
              .gte("start_time", at(start))
              .lt("start_time", at(start + DAY)),
            supabase
              .from("whatsapp_messages")
              .select("id", { count: "exact", head: true })
              .eq("workspace_id", ws)
              .eq("direction", "inbound")
              .eq("status", "received"),
            supabase
              .from("crm_deals")
              .select("amount, currency")
              .eq("workspace_id", ws)
              .eq("status", "won")
              .gte("closed_at", at(start - 29 * DAY))
              .limit(1000),
            supabase.from("ad_campaigns").select("id, currency").eq("workspace_id", ws).eq("is_demo", false).limit(1000),
            supabase
              .from("ad_metrics_daily")
              .select("spend, campaign_id")
              .eq("workspace_id", ws)
              .eq("is_demo", false)
              .gte("date", at(start - 29 * DAY).slice(0, 10))
              .limit(1000),
            supabase
              .from("voice_call_sessions")
              .select("id, from_number, created_at")
              .eq("workspace_id", ws)
              .eq("direction", "inbound")
              .in("status", ["no_answer", "missed", "busy"])
              .gte("created_at", at(start - 6 * DAY))
              .order("created_at", { ascending: false })
              .limit(5),
            supabase
              .from("leads")
              .select("id, full_name, score")
              .eq("workspace_id", ws)
              .gte("score", HOT_SCORE)
              .order("score", { ascending: false })
              .order("id")
              .limit(25),
          ]);
          for (const r of [...perDay, tasks, bookings, unread, won, campaigns, spend, calls, hot]) {
            if (r.error) throw r.error;
          }

          const hotRows = hot.data ?? [];
          const open = hotRows.length
            ? await supabase
                .from("crm_tasks")
                .select("lead_id")
                .eq("workspace_id", ws)
                .neq("status", "done")
                .in("lead_id", hotRows.map((l) => l.id))
            : { data: [], error: null };
          if (open.error) throw open.error;
          const followed = new Set((open.data ?? []).map((t) => t.lead_id));

          const currencyOf = new Map((campaigns.data ?? []).map((c) => [c.id, c.currency]));

          return {
            newLeads: perDay.reduce((sum, r) => sum + (r.count ?? 0), 0),
            followUpsDue: tasks.count ?? 0,
            bookingsToday: bookings.count ?? 0,
            unreadMessages: unread.count ?? 0,
            revenue30d: singleCurrency((won.data ?? []).map((d) => ({ amount: Number(d.amount ?? 0), currency: d.currency }))),
            adSpend30d: singleCurrency(
              (spend.data ?? []).map((m) => ({
                amount: Number(m.spend ?? 0),
                currency: currencyOf.get(m.campaign_id ?? "") ?? null,
              })),
            ),
            leadsByDay: days.map((d, i) => ({ day: at(d), count: perDay[i]?.count ?? 0 })),
            missedCalls: (calls.data ?? []).map((c) => ({
              id: c.id,
              fromNumber: c.from_number,
              at: new Date(c.created_at).toISOString(),
            })),
            hotLeads: hotRows
              .filter((l) => !followed.has(l.id))
              .slice(0, 5)
              .map((l) => ({ id: l.id, name: l.full_name || "Unnamed lead", score: l.score ?? 0 })),
          };
        },
      }),
    ),
  },
});
