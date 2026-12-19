import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import { apiError } from "@/lib/api-route";
import {
  plainText,
  type ThreadChannelName,
  type ThreadMessageRow,
} from "@/lib/api-schemas/mobile-thread";

type Client = SupabaseClient<Database>;

const PAGE = 60;
const iso = (value: string) => new Date(value).toISOString();
// ilike treats % and _ as wildcards; an address must match itself only.
const literal = (value: string) => value.replace(/[\\%_]/g, (c) => `\\${c}`);

/** Only people in the business may read or send; row-level security hides the row from everyone else. */
export async function requireWorkspaceMember(
  supabase: Client,
  userId: string,
  workspaceId: string,
): Promise<void> {
  const { data, error } = await supabase
    .from("workspace_members")
    .select("workspace_id")
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw apiError(403, "You don't have access to this business");
}

export interface LoadedThread {
  title: string;
  contactId: string | null;
  /** Oldest first, the latest 60. */
  messages: ThreadMessageRow[];
}

export async function loadThread(
  supabase: Client,
  workspaceId: string,
  channel: ThreadChannelName,
  key: string,
): Promise<LoadedThread> {
  let title = key;
  let contactId: string | null = null;
  let messages: ThreadMessageRow[] = [];

  if (channel === "whatsapp") {
    const { data, error } = await supabase
      .from("whatsapp_messages")
      .select(
        "id, direction, body, status, created_at, contact_id, template_name",
      )
      .eq("workspace_id", workspaceId)
      .eq("phone_number", key)
      .order("created_at", { ascending: false })
      .order("id")
      .limit(PAGE);
    if (error) throw error;
    contactId = data.find((m) => m.contact_id)?.contact_id ?? null;
    messages = data.map((m) => ({
      id: m.id,
      outbound: m.direction !== "inbound",
      text: m.body || (m.template_name ? `Template: ${m.template_name}` : ""),
      subject: null,
      at: iso(m.created_at),
      status: m.direction === "inbound" ? null : m.status,
    }));
  } else if (channel === "sms") {
    const columns =
      "id, direction, message, status, created_at, contact_id" as const;
    const [sent, received] = await Promise.all([
      supabase
        .from("sms_logs")
        .select(columns)
        .eq("workspace_id", workspaceId)
        .eq("to_number", key)
        .neq("direction", "inbound")
        .order("created_at", { ascending: false })
        .order("id")
        .limit(PAGE),
      supabase
        .from("sms_logs")
        .select(columns)
        .eq("workspace_id", workspaceId)
        .eq("from_number", key)
        .eq("direction", "inbound")
        .order("created_at", { ascending: false })
        .order("id")
        .limit(PAGE),
    ]);
    if (sent.error) throw sent.error;
    if (received.error) throw received.error;
    const rows = [...sent.data, ...received.data];
    contactId = rows.find((m) => m.contact_id)?.contact_id ?? null;
    messages = rows.map((m) => ({
      id: m.id,
      outbound: m.direction !== "inbound",
      text: m.message ?? "",
      subject: null,
      at: iso(m.created_at),
      status: m.direction === "inbound" ? null : m.status,
    }));
  } else if (channel === "email") {
    const columns = "id, direction, subject, body, status, created_at" as const;
    const [sent, received] = await Promise.all([
      supabase
        .from("email_logs")
        .select(columns)
        .eq("workspace_id", workspaceId)
        .ilike("to_email", literal(key))
        .neq("direction", "inbound")
        .order("created_at", { ascending: false })
        .order("id")
        .limit(PAGE),
      supabase
        .from("email_logs")
        .select(columns)
        .eq("workspace_id", workspaceId)
        .ilike("from_email", literal(key))
        .eq("direction", "inbound")
        .order("created_at", { ascending: false })
        .order("id")
        .limit(PAGE),
    ]);
    if (sent.error) throw sent.error;
    if (received.error) throw received.error;
    messages = [...sent.data, ...received.data].map((m) => ({
      id: m.id,
      outbound: m.direction !== "inbound",
      text: plainText(m.body ?? "").slice(0, 4000),
      subject: m.subject,
      at: iso(m.created_at),
      status: m.direction === "inbound" ? null : m.status,
    }));
  } else {
    const { data, error } = await supabase
      .from("social_messages")
      .select("id, direction, body, status, created_at, sender_username")
      .eq("workspace_id", workspaceId)
      .eq("channel_type", "dm")
      .eq("platform", channel === "instagram" ? "instagram" : "facebook")
      .eq("sender_id", key)
      .order("created_at", { ascending: false })
      .order("id")
      .limit(PAGE);
    if (error) throw error;
    title =
      data.find((m) => m.sender_username)?.sender_username ?? "Unknown sender";
    messages = data.map((m) => ({
      id: m.id,
      outbound: m.direction !== "inbound",
      text: m.body ?? "",
      subject: null,
      at: iso(m.created_at),
      status: m.direction === "inbound" ? null : m.status,
    }));
  }

  if (contactId) {
    const contact = await supabase
      .from("contacts")
      .select("full_name")
      .eq("id", contactId)
      .maybeSingle();
    if (contact.error) throw contact.error;
    if (contact.data?.full_name) title = contact.data.full_name;
  }

  messages.sort((a, b) => a.at.localeCompare(b.at));
  return { title, contactId, messages: messages.slice(-PAGE) };
}

export interface FunctionAnswer {
  ok: boolean;
  status: number;
  data: Record<string, unknown>;
}

/**
 * Runs one of the platform's own messaging functions as the person using the phone, so the same
 * membership checks, consent rules and credit deductions apply as on the website.
 */
export async function callPlatformFunction(
  request: Request,
  name: string,
  body: Record<string, unknown>,
): Promise<FunctionAnswer> {
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  const authorization = request.headers.get("Authorization");
  if (!url || !key)
    throw new Error("Missing SUPABASE_URL or SUPABASE_PUBLISHABLE_KEY");
  if (!authorization) throw apiError(401, "Sign in again");
  const response = await fetch(`${url}/functions/v1/${name}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: authorization,
      apikey: key,
    },
    body: JSON.stringify(body),
  });
  let data: Record<string, unknown> = {};
  try {
    const parsed: unknown = await response.json();
    if (parsed && typeof parsed === "object")
      data = parsed as Record<string, unknown>;
  } catch {
    // A function that answered without JSON is treated as a plain failure below.
  }
  return { ok: response.ok, status: response.status, data };
}

/** The function's own explanation, when it gave one in words a person can act on. */
export function functionProblem(
  answer: FunctionAnswer,
  fallback: string,
): string {
  const text = answer.data["error"];
  return typeof text === "string" && text.trim() && !text.trim().startsWith("{")
    ? text.trim().slice(0, 240)
    : fallback;
}
