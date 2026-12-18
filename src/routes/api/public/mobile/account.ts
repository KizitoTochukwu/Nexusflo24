import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiGet, apiHandlers } from "@/lib/api-route";

const Output = z.object({
  email: z.string().nullable(),
  fullName: z.string().nullable(),
  workspaces: z.array(z.object({ id: z.uuid(), name: z.string(), role: z.string() })),
  plan: z
    .object({
      name: z.string(),
      status: z.string(),
      billingCycle: z.string().nullable(),
      currentPeriodEnd: z.iso.datetime({ offset: true }).nullable(),
      cancelAtPeriodEnd: z.boolean(),
    })
    .nullable(),
});

const iso = (value: string | null) => (value ? new Date(value).toISOString() : null);

export const Route = createFileRoute("/api/public/mobile/account")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileAccount",
        summary: "The signed-in user's profile, workspaces and current plan",
        output: Output,
        handler: async ({ supabase, userId }) => {
          const [profile, members, sub] = await Promise.all([
            supabase.from("profiles").select("email, full_name").eq("id", userId).maybeSingle(),
            supabase.from("workspace_members").select("role, workspace_id, created_at").eq("user_id", userId).order("created_at"),
            supabase
              .from("subscriptions")
              .select("plan, status, billing_cycle, current_period_end, cancel_at_period_end")
              .eq("user_id", userId)
              .order("updated_at", { ascending: false })
              .limit(1)
              .maybeSingle(),
          ]);
          if (profile.error) throw profile.error;
          if (members.error) throw members.error;
          if (sub.error) throw sub.error;
          const ids = members.data.map((m) => m.workspace_id);
          const spaces = ids.length
            ? await supabase.from("workspaces").select("id, name").in("id", ids)
            : { data: [], error: null };
          if (spaces.error) throw spaces.error;
          const names = new Map(spaces.data.map((w) => [w.id, w.name]));
          return {
            email: profile.data?.email ?? null,
            fullName: profile.data?.full_name ?? null,
            workspaces: members.data
              .filter((m) => names.has(m.workspace_id))
              .map((m) => ({ id: m.workspace_id, name: names.get(m.workspace_id) ?? "Workspace", role: m.role })),
            plan: sub.data
              ? {
                  name: sub.data.plan,
                  status: sub.data.status,
                  billingCycle: sub.data.billing_cycle,
                  currentPeriodEnd: iso(sub.data.current_period_end),
                  cancelAtPeriodEnd: sub.data.cancel_at_period_end ?? false,
                }
              : null,
          };
        },
      }),
    ),
  },
});
