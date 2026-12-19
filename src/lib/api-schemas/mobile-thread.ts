import { z } from "zod/v4";

export const ThreadChannel = z.enum([
  "whatsapp",
  "sms",
  "email",
  "messenger",
  "instagram",
]);
export type ThreadChannelName = z.infer<typeof ThreadChannel>;

/** WhatsApp only lets a business write freely for 24 hours after the customer's last message. */
export const WHATSAPP_WINDOW_MS = 24 * 60 * 60 * 1000;

export function whatsappWindowOpen(
  lastInboundAt: string | null,
  now = Date.now(),
): boolean {
  if (!lastInboundAt) return false;
  return now - new Date(lastInboundAt).getTime() < WHATSAPP_WINDOW_MS;
}

/** Splits a thread id from the inbox ("whatsapp:+447...") into its channel and the other person's address. */
export function parseThreadId(
  threadId: string,
): { channel: ThreadChannelName; key: string } | null {
  const at = threadId.indexOf(":");
  if (at < 1) return null;
  const channel = ThreadChannel.safeParse(threadId.slice(0, at));
  const key = threadId.slice(at + 1).trim();
  if (!channel.success || !key) return null;
  return { channel: channel.data, key };
}

/** Email bodies are stored as HTML; the phone shows their text. */
export function plainText(html: string): string {
  return html
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>|<\/p>|<\/div>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export const ThreadMessage = z.object({
  id: z.string(),
  outbound: z.boolean(),
  text: z.string(),
  subject: z.string().nullable(),
  at: z.iso.datetime({ offset: true }),
  /** The delivery state as the channel reported it, e.g. submitted, delivered, failed. */
  status: z.string().nullable(),
});
export type ThreadMessageRow = z.input<typeof ThreadMessage>;
