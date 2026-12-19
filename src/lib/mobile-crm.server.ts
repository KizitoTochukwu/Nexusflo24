import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";

type Client = SupabaseClient<Database>;
type Json = Exclude<Database["public"]["Tables"]["crm_audit_log"]["Insert"]["before_data"], undefined>;

interface TimelineEntry {
  workspaceId: string;
  recordType: "contact" | "deal";
  recordId: string;
  activityType: string;
  title: string;
  description?: string | undefined;
  userId: string;
  /** Stable key so a retried request cannot write the same event twice. */
  externalEventId?: string | undefined;
}

/**
 * The phone's copy of the web app's CRM timeline write (src/lib/crm/events.ts): best-effort,
 * so a timeline failure never undoes the change the person just made.
 */
export async function logMobileActivity(supabase: Client, entry: TimelineEntry): Promise<void> {
  const { error } = await supabase.from("crm_activities").insert({
    workspace_id: entry.workspaceId,
    record_type: entry.recordType,
    record_id: entry.recordId,
    activity_type: entry.activityType,
    title: entry.title,
    description: entry.description ?? null,
    actor_user_id: entry.userId,
    source: "mobile_app",
    external_event_id: entry.externalEventId ?? null,
    meta: {},
  });
  // 23505: a retry already logged this event.
  if (error && error.code !== "23505") console.error("[mobile] timeline write failed", error.code);
}

export async function logMobileAudit(
  supabase: Client,
  entry: { workspaceId: string; recordType: "contact" | "deal"; recordId: string; action: "create" | "update"; userId: string; before?: unknown; after?: unknown },
): Promise<void> {
  const { error } = await supabase.from("crm_audit_log").insert({
    workspace_id: entry.workspaceId,
    record_type: entry.recordType,
    record_id: entry.recordId,
    action: entry.action,
    actor_user_id: entry.userId,
    before_data: (entry.before ?? null) as Json,
    after_data: (entry.after ?? null) as Json,
  });
  if (error) console.error("[mobile] audit write failed", error.code);
}
