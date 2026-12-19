import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiError, apiHandlers, apiPost } from "@/lib/api-route";
import { parseThreadId } from "@/lib/api-schemas/mobile-thread";
import {
  callPlatformFunction,
  loadThread,
  requireWorkspaceMember,
} from "@/lib/mobile-messaging.server";

export const Route = createFileRoute("/api/public/mobile/reply-suggestion")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "suggestMobileReply",
        summary:
          "Nexus AI drafts the next reply in a conversation; nothing is sent",
        input: z.object({
          workspaceId: z.uuid(),
          threadId: z.string().min(3).max(320),
        }),
        output: z.object({ text: z.string() }),
        handler: async ({ input, supabase, userId, request }) => {
          const parsed = parseThreadId(input.threadId);
          if (!parsed) throw apiError(400, "That conversation can't be opened");
          await requireWorkspaceMember(supabase, userId, input.workspaceId);
          const thread = await loadThread(
            supabase,
            input.workspaceId,
            parsed.channel,
            parsed.key,
          );
          const lines = thread.messages
            .filter((m) => m.text.trim())
            .slice(-20)
            .map(
              (m) =>
                `${m.outbound ? "You" : "Customer"}: ${m.text.slice(0, 600)}`,
            );
          if (!lines.length)
            throw apiError(409, "There are no messages to reply to yet");
          const conversation = `Channel: ${parsed.channel}\n${lines.join("\n")}`;

          // The same Nexus AI capability the website's inbox uses for its AI Reply button.
          const answer = await callPlatformFunction(request, "nexus-ai", {
            workspaceId: input.workspaceId,
            capability: "reply_suggestion",
            messages: [
              {
                role: "user",
                content: `Draft the next reply in this conversation. Keep it under 3 sentences and return only the message text.\n\nConversation:\n${conversation}`,
              },
            ],
            context: {
              recordType: "Conversation",
              recordSummary: conversation.slice(0, 4000),
            },
            persist: false,
          });
          if (answer.status === 429)
            throw apiError(
              429,
              "Nexus AI has reached its hourly limit for this business",
            );
          const reply = answer.data["reply"];
          if (!answer.ok || typeof reply !== "string" || !reply.trim())
            throw apiError(502, "Nexus AI couldn't draft a reply");
          return { text: reply.trim().slice(0, 2000) };
        },
      }),
    ),
  },
});
