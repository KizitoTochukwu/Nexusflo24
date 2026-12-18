import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiGet, apiHandlers } from "@/lib/api-route";

const Channel = z.enum(["whatsapp", "sms", "email", "messenger", "instagram"]);
type ChannelName = z.infer<typeof Channel>;

const Thread = z.object({
  id: z.string(),
  channel: Channel,
  title: z.string(),
  preview: z.string(),
  lastAt: z.iso.datetime({ offset: true }),
  unread: z.number(),
});

interface Row {
  channel: ChannelName;
  key: string;
  title: string;
  preview: string;
  at: string;
  unread: boolean;
  contactId: string | null;
}

export const Route = createFileRoute("/api/public/mobile/inbox")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobileThreads",
        summary: "Recent conversations across WhatsApp, SMS, email, Messenger and Instagram",
        input: z.object({ workspaceId: z.uuid(), channel: Channel.optional() }),
        output: z.object({ threads: z.array(Thread) }),
        handler: async ({ input, supabase }) => {
          const ws = input.workspaceId;
          const want = (c: ChannelName) => !input.channel || input.channel === c;
          const social = want("messenger") || want("instagram");
          const none = { data: [], error: null };

          const [wa, sms, email, dm] = await Promise.all([
            want("whatsapp")
              ? supabase
                  .from("whatsapp_messages")
                  .select("phone_number, body, direction, status, created_at, contact_id")
                  .eq("workspace_id", ws)
                  .order("created_at", { ascending: false })
                  .limit(400)
              : none,
            want("sms")
              ? supabase
                  .from("sms_logs")
                  .select("to_number, from_number, message, direction, created_at, contact_id")
                  .eq("workspace_id", ws)
                  .order("created_at", { ascending: false })
                  .limit(400)
              : none,
            want("email")
              ? supabase
                  .from("email_logs")
                  .select("to_email, from_email, subject, direction, created_at")
                  .eq("workspace_id", ws)
                  .order("created_at", { ascending: false })
                  .limit(400)
              : none,
            social
              ? supabase
                  .from("social_messages")
                  .select("platform, sender_id, sender_username, body, direction, created_at")
                  .eq("workspace_id", ws)
                  .eq("channel_type", "dm")
                  .order("created_at", { ascending: false })
                  .limit(400)
              : none,
          ]);
          for (const r of [wa, sms, email, dm]) if (r.error) throw r.error;

          const rows: Row[] = [];
          for (const m of wa.data ?? []) {
            rows.push({
              channel: "whatsapp",
              key: m.phone_number,
              title: m.phone_number,
              preview: m.body ?? "",
              at: m.created_at,
              unread: m.direction === "inbound" && m.status === "received",
              contactId: m.contact_id,
            });
          }
          for (const m of sms.data ?? []) {
            const number = (m.direction === "inbound" ? m.from_number : m.to_number) ?? "";
            if (!number) continue;
            rows.push({ channel: "sms", key: number, title: number, preview: m.message ?? "", at: m.created_at, unread: false, contactId: m.contact_id });
          }
          for (const m of email.data ?? []) {
            const address = (m.direction === "inbound" ? m.from_email : m.to_email) ?? "";
            if (!address) continue;
            rows.push({ channel: "email", key: address.toLowerCase(), title: address, preview: m.subject ?? "", at: m.created_at, unread: false, contactId: null });
          }
          for (const m of dm.data ?? []) {
            const channel: ChannelName = m.platform === "instagram" ? "instagram" : "messenger";
            if (!want(channel) || !m.sender_id) continue;
            rows.push({
              channel,
              key: m.sender_id,
              title: m.sender_username || "Unknown sender",
              preview: m.body ?? "",
              at: m.created_at,
              unread: false,
              contactId: null,
            });
          }

          const contactIds = [...new Set(rows.map((r) => r.contactId).filter((id): id is string => !!id))].slice(0, 200);
          const contacts = contactIds.length
            ? await supabase.from("contacts").select("id, full_name").in("id", contactIds)
            : { data: [], error: null };
          if (contacts.error) throw contacts.error;
          const names = new Map((contacts.data ?? []).map((c) => [c.id, c.full_name]));

          // Rows arrive newest first per channel, so the first row of a thread is its latest message.
          const threads = new Map<string, z.input<typeof Thread>>();
          for (const row of rows) {
            const id = `${row.channel}:${row.key}`;
            const existing = threads.get(id);
            if (existing) {
              if (row.unread) existing.unread += 1;
              continue;
            }
            threads.set(id, {
              id,
              channel: row.channel,
              title: (row.contactId && names.get(row.contactId)) || row.title,
              preview: row.preview.slice(0, 140),
              lastAt: new Date(row.at).toISOString(),
              unread: row.unread ? 1 : 0,
            });
          }
          return { threads: [...threads.values()].sort((a, b) => b.lastAt.localeCompare(a.lastAt)).slice(0, 100) };
        },
      }),
    ),
  },
});
