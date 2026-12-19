import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiError, apiGet, apiHandlers, apiPost } from "@/lib/api-route";
import {
  escapeHtml,
  parseThreadId,
  ThreadChannel,
  ThreadMessage,
  whatsappWindowOpen,
} from "@/lib/api-schemas/mobile-thread";
import {
  callPlatformFunction,
  functionProblem,
  loadThread,
  requireWorkspaceMember,
} from "@/lib/mobile-messaging.server";

const Template = z.object({
  name: z.string(),
  language: z.string(),
  preview: z.string(),
});

const ThreadInput = z.object({
  workspaceId: z.uuid(),
  threadId: z.string().min(3).max(320),
});

function parse(threadId: string) {
  const parsed = parseThreadId(threadId);
  if (!parsed) throw apiError(400, "That conversation can't be opened");
  return parsed;
}

export const Route = createFileRoute("/api/public/mobile/thread")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileThread",
        summary:
          "One conversation's latest messages, with the WhatsApp reply window and approved templates",
        input: ThreadInput,
        output: z.object({
          channel: ThreadChannel,
          title: z.string(),
          contactId: z.uuid().nullable(),
          messages: z.array(ThreadMessage),
          whatsapp: z
            .object({ windowOpen: z.boolean(), templates: z.array(Template) })
            .nullable(),
        }),
        handler: async ({ input, supabase, userId }) => {
          const { channel, key } = parse(input.threadId);
          await requireWorkspaceMember(supabase, userId, input.workspaceId);
          const thread = await loadThread(
            supabase,
            input.workspaceId,
            channel,
            key,
          );
          if (channel !== "whatsapp")
            return { channel, ...thread, whatsapp: null };

          const templates = await supabase
            .from("whatsapp_templates")
            .select("name, language, body_preview")
            .eq("workspace_id", input.workspaceId)
            .eq("status", "approved")
            .order("name")
            .limit(50);
          if (templates.error) throw templates.error;
          const lastInbound =
            [...thread.messages].reverse().find((m) => !m.outbound)?.at ?? null;
          return {
            channel,
            ...thread,
            whatsapp: {
              windowOpen: whatsappWindowOpen(lastInbound),
              templates: templates.data.map((t) => ({
                name: t.name,
                language: t.language,
                preview: t.body_preview ?? "",
              })),
            },
          };
        },
      }),
      apiPost({
        name: "sendMobileMessage",
        summary:
          "Sends a reply in a conversation through the platform's own sending functions",
        input: ThreadInput.extend({
          text: z.string().trim().max(2000).optional(),
          template: z
            .object({
              name: z.string().min(1).max(200),
              language: z.string().min(2).max(20),
            })
            .optional(),
        }),
        output: z.object({ sent: z.boolean(), notice: z.string().nullable() }),
        handler: async ({ input, supabase, userId, request }) => {
          const { channel, key } = parse(input.threadId);
          await requireWorkspaceMember(supabase, userId, input.workspaceId);
          const text = input.text ?? "";
          if (input.template && channel !== "whatsapp")
            throw apiError(400, "Templates are for WhatsApp conversations");
          if (!input.template && !text)
            throw apiError(400, "Write a message first");
          const failed = (notice: string) => ({ sent: false, notice });

          if (channel === "whatsapp") {
            if (input.template) {
              const approved = await supabase
                .from("whatsapp_templates")
                .select("id")
                .eq("workspace_id", input.workspaceId)
                .eq("name", input.template.name)
                .eq("language", input.template.language)
                .eq("status", "approved")
                .maybeSingle();
              if (approved.error) throw approved.error;
              if (!approved.data)
                throw apiError(
                  400,
                  "That template isn't approved for this business",
                );
            }
            const answer = await callPlatformFunction(
              request,
              "whatsapp-send",
              {
                workspaceId: input.workspaceId,
                to: key,
                ...(input.template
                  ? { template: input.template, body: "" }
                  : { body: text }),
              },
            );
            // WhatsApp answers 200 with success:false when it refuses a message (closed window, opt-out, limits).
            if (!answer.ok || answer.data["success"] === false) {
              return failed(
                answer.data["reason"] === "window_closed"
                  ? "It's been more than 24 hours since their last message, so WhatsApp only allows an approved template."
                  : functionProblem(
                      answer,
                      "WhatsApp didn't accept this message. Try again.",
                    ),
              );
            }
            // Accepted by WhatsApp is not the same as delivered: the delivery state arrives later.
            return { sent: true, notice: null };
          }

          if (channel === "sms") {
            const answer = await callPlatformFunction(request, "sms-send", {
              workspaceId: input.workspaceId,
              to: key,
              message: text,
            });
            if (!answer.ok || answer.data["success"] === false)
              return failed(
                functionProblem(
                  answer,
                  "This text couldn't be sent. Try again.",
                ),
              );
            return { sent: true, notice: null };
          }

          if (channel === "email") {
            const html = `<p>${escapeHtml(text).replace(/\n/g, "<br>")}</p>`;
            const answer = await callPlatformFunction(request, "email-send", {
              workspaceId: input.workspaceId,
              to: key,
              subject: "Re: Conversation",
              html,
            });
            if (!answer.ok || answer.data["success"] === false)
              return failed(
                functionProblem(
                  answer,
                  "This email couldn't be sent. Try again.",
                ),
              );
            return { sent: true, notice: null };
          }

          const answer = await callPlatformFunction(request, "meta-send", {
            workspace_id: input.workspaceId,
            platform: channel === "instagram" ? "instagram" : "facebook",
            recipient_id: key,
            message: text,
          });
          if (!answer.ok || answer.data["success"] === false)
            return failed(
              functionProblem(
                answer,
                "This message couldn't be sent. Try again.",
              ),
            );
          return { sent: true, notice: null };
        },
      }),
    ),
  },
});
