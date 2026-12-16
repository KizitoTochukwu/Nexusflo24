// Server-side tools the receptionist may use during a live call.
//
// Nothing here trusts the model: every tool is permission-checked against the
// assistant's published settings, scoped to the call's workspace, and made
// idempotent so a repeated tool call never double-books or double-logs.
//
// Tools: check_availability, book_appointment, request_callback, transfer_call.
import { createClient } from "npm:@supabase/supabase-js@2";
import { requireInternalOrWorkspaceMember } from "../_shared/caller-auth.ts";
import { requireGatewayToken } from "../_shared/voice-gateway-token.ts";
import { normalizePhoneE164 } from "../_shared/phone.ts";
import { syncCallToCrm } from "../_shared/voiceCrm.ts";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { resolveChannelCredentials } from "../_shared/channel-credentials.ts";
import { redirectVoiceCall } from "../_shared/voiceTransfer.ts";
import { toolArguments } from "./toolArguments.ts";

import { z } from "npm:zod@3.25.76";

export const voiceToolRequestSchema = z.object({
  call_session_id: z.string().uuid(),
  tool: z.enum(["check_availability", "book_appointment", "request_callback", "transfer_call"]),
  args: z.record(z.unknown()).optional(),
  input: z.record(z.unknown()).optional(),
  idempotency_key: z.string().max(120).optional(),
});

const TOOLS = ["check_availability", "book_appointment", "request_callback", "transfer_call"] as const;
type ToolName = (typeof TOOLS)[number];

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

/** Tool replies are read aloud, so every failure carries a sentence the assistant can say. */
function toolError(message: string, spoken: string, status = 200) {
  return json({ ok: false, error: message, say: spoken }, status);
}

function isUuid(v: unknown) {
  return typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);
}

async function logEvent(
  admin: any,
  call: any,
  eventType: string,
  payload: Record<string, unknown>,
  externalEventId?: string | null,
) {
  await admin.from("voice_call_events").insert({
    workspace_id: call.workspace_id,
    call_session_id: call.id,
    event_type: eventType,
    external_event_id: externalEventId ?? null,
    payload,
  });
}

/** Returns a previously stored result for this idempotency key, if any. */
async function previousResult(admin: any, call: any, key: string | null) {
  if (!key) return null;
  const { data } = await admin
    .from("voice_call_events")
    .select("payload")
    .eq("call_session_id", call.id)
    .eq("external_event_id", key)
    .maybeSingle();
  return data?.payload?.result ?? null;
}

async function invokeFunction(name: string, body: unknown) {
  const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/${name}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
    },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false } },
  );

  try {
    const parsed = voiceToolRequestSchema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return toolError("Invalid tool request", "Sorry, something went wrong.", 400);
    const body = parsed.data;
    const tool = String(body.tool || "") as ToolName;
    const callSessionId = String(body.call_session_id || "");
    const args = toolArguments(body);
    const idempotencyKey = body.idempotency_key ? String(body.idempotency_key).slice(0, 120) : null;

    if (!TOOLS.includes(tool)) return toolError("Unknown tool", "Sorry, I can't do that on this call.", 400);
    if (!isUuid(callSessionId)) return toolError("A valid call_session_id is required", "Sorry, something went wrong.", 400);

    const { data: call } = await admin
      .from("voice_call_sessions")
      .select("*")
      .eq("id", callSessionId)
      .maybeSingle();
    if (!call) return toolError("Call not found", "Sorry, something went wrong.", 404);

    // The voice gateway presents a short-lived token scoped to this one call
    // and the tools that call is allowed to use; everyone else must be an
    // internal caller or a member of the workspace.
    const gatewayClaims = await requireGatewayToken(req);
    if (gatewayClaims) {
      if (gatewayClaims.call_session_id !== call.id || gatewayClaims.workspace_id !== call.workspace_id) {
        return toolError("Token does not match this call", "Sorry, something went wrong.", 403);
      }
      if (Array.isArray(gatewayClaims.tools) && !gatewayClaims.tools.includes(tool)) {
        return toolError("Tool not permitted for this call", "Sorry, I can't do that on this call.", 403);
      }
    } else {
      const denied = await requireInternalOrWorkspaceMember(req, admin, call.workspace_id);
      if (denied) return new Response(denied.body, { status: denied.status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }


    const { data: assistant } = await admin
      .from("voice_assistants")
      .select("id, name, config")
      .eq("id", call.assistant_id ?? "00000000-0000-0000-0000-000000000000")
      .maybeSingle();
    const config = (assistant?.config ?? {}) as Record<string, any>;

    const cached = await previousResult(admin, call, idempotencyKey);
    if (cached) return json({ ok: true, repeated: true, ...cached });

    // ---------------------------------------------------------------- availability
    if (tool === "check_availability") {
      if (!config.bookingEnabled || !isUuid(config.bookingPageId)) {
        return toolError(
          "Booking is not enabled for this assistant",
          "I can't book appointments myself, but I can take your details and have someone call you back.",
        );
      }
      const date = typeof args.date === "string" && args.date.trim() ? args.date.trim() : new Date().toISOString().slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return toolError("date must be YYYY-MM-DD", "Which day were you thinking of?");
      }
      const { ok, data } = await invokeFunction("booking-availability", {
        booking_page_id: config.bookingPageId,
        date,
      });
      if (!ok) {
        return toolError("Availability lookup failed", "I can't see the diary right now — may I take your number and have someone call you back?");
      }
      const slots: string[] = Array.isArray(data?.slots) ? data.slots.slice(0, 6) : [];
      await logEvent(admin, call, "tool.check_availability", { date, slot_count: slots.length });
      return json({
        ok: true,
        date,
        slots,
        say: slots.length
          ? "Here are the next available times."
          : "There's nothing free that day — shall I look at another day?",
      });
    }

    // ------------------------------------------------------------------- booking
    if (tool === "book_appointment") {
      if (!config.bookingEnabled || !isUuid(config.bookingPageId)) {
        return toolError("Booking is not enabled for this assistant", "I can't book that myself, but I'll arrange a call back.");
      }
      const startTime = typeof args.start_time === "string" ? args.start_time : "";
      const name = String(args.name || "").trim();
      const email = String(args.email || "").trim().toLowerCase();
      const phone = normalizePhoneE164(String(args.phone || "") || call.from_number);
      const notes = typeof args.notes === "string" ? args.notes.slice(0, 2000) : null;

      if (!startTime || Number.isNaN(Date.parse(startTime))) {
        return toolError("A valid start_time is required", "Which of those times would you like?");
      }
      if (new Date(startTime).getTime() < Date.now()) {
        return toolError("start_time is in the past", "That time has already passed — shall we find another?");
      }
      if (!name) return toolError("A name is required", "Can I take your full name for the booking?");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return toolError("A valid email is required", "Can I take an email address so I can send you the confirmation?");
      }

      const { ok, data } = await invokeFunction("book-appointment", {
        booking_page_id: config.bookingPageId,
        guest_name: name,
        guest_email: email,
        guest_phone: phone,
        start_time: startTime,
        notes: [notes, `Booked by phone with ${assistant?.name ?? "the receptionist"}.`].filter(Boolean).join("\n"),
      });
      if (!ok || !data?.booking?.id) {
        const reason = String(data?.error || "Booking failed");
        const spoken = /no longer available|already booked|taken/i.test(reason)
          ? "I'm sorry, that slot has just gone — shall I offer you another time?"
          : "I couldn't complete the booking just now — I'll have a colleague call you back to confirm.";
        await logEvent(admin, call, "tool.book_appointment.failed", { reason });
        return toolError(reason, spoken);
      }

      const bookingId = data.booking.id as string;
      await admin
        .from("voice_call_sessions")
        .update({ booking_id: bookingId, outcome: "booked" })
        .eq("id", call.id);
      if (call.contact_id) {
        await admin.from("bookings").update({ contact_id: call.contact_id }).eq("id", bookingId);
      }

      const result = { booking_id: bookingId, start_time: startTime };
      await logEvent(admin, call, "tool.book_appointment", { result, args: { startTime, email } }, idempotencyKey);
      return json({ ...result, ok: true, say: "That's booked — you'll get a confirmation shortly." });
    }

    // ----------------------------------------------------------------- callback
    if (tool === "request_callback") {
      const name = String(args.name || "").trim() || "Phone caller";
      const phone = normalizePhoneE164(String(args.phone || "") || call.from_number);
      const reason = typeof args.reason === "string" ? args.reason.slice(0, 2000) : null;
      const preferredTime = typeof args.preferred_time === "string" ? args.preferred_time.slice(0, 200) : null;
      if (!phone) {
        return toolError("A contactable number is required", "What's the best number to call you back on?");
      }

      // Make sure the caller exists in the CRM before the task points at them.
      let contactId: string | null = call.contact_id ?? null;
      if (!contactId) {
        const synced = await syncCallToCrm(admin, call.id).catch(() => null);
        contactId = synced?.contactId ?? null;
      }

      const dueAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      const dedupeKey = `voice-callback:${call.id}`;
      const row = {
        workspace_id: call.workspace_id,
        title: `Call back ${name}${phone ? ` on ${phone}` : ""}`,
        description: [reason, preferredTime && `Preferred time: ${preferredTime}`].filter(Boolean).join("\n") || null,
        status: "open",
        priority: "high",
        due_date: dueAt,
        task_type: "call",
        dedupe_key: dedupeKey,
        contact_id: contactId,
        assigned_to: config.ownerUserId ?? null,
      };

      // One callback task per call, even if the caller asks twice.
      const { data: existingTask } = await admin
        .from("crm_tasks")
        .select("id")
        .eq("workspace_id", call.workspace_id)
        .eq("dedupe_key", dedupeKey)
        .maybeSingle();

      let task: { id: string } | null = existingTask ?? null;
      if (task) {
        await admin.from("crm_tasks").update(row).eq("id", task.id);
      } else {
        const { data: inserted, error: taskError } = await admin
          .from("crm_tasks")
          .insert(row)
          .select("id")
          .maybeSingle();
        if (taskError) console.error("[voice-tools] callback task failed", taskError.message);
        task = inserted ?? null;
      }



      const result = { task_id: task?.id ?? null, contact_id: contactId, phone };
      await admin.from("voice_call_sessions").update({ outcome: "callback_requested" }).eq("id", call.id);
      await logEvent(admin, call, "tool.request_callback", { result }, idempotencyKey);
      return json({ ...result, ok: true, say: "I've asked a colleague to call you back — they'll be in touch within one working day." });
    }

    // ----------------------------------------------------------------- transfer
    if (tool === "transfer_call") {
      const number = normalizePhoneE164(String(config.transferNumber || ""));
      if (!config.transferEnabled || !number) {
        return toolError(
          "Transfer is not enabled for this assistant",
          "I can't put you through right now, but I can take your details and have someone call you back.",
        );
      }
      const reason = typeof args.reason === "string" ? args.reason.slice(0, 500) : null;
      try {
        const credentials = await resolveChannelCredentials(call.workspace_id, "sms", {
          account_sid: Deno.env.get("TWILIO_ACCOUNT_SID"),
          auth_token: Deno.env.get("TWILIO_AUTH_TOKEN"),
        });
        await redirectVoiceCall(call, number, credentials.config);
      } catch (err) {
        console.error("[voice-tools] transfer failed", err instanceof Error ? err.message : "Transfer failed");
        return toolError("Transfer could not be completed", "I couldn't put you through just now. May I arrange a call back instead?");
      }
      const result = { transfer_to: number, transfer_started: true };
      await admin.from("voice_call_sessions").update({ outcome: "transferred" }).eq("id", call.id);
      await logEvent(admin, call, "tool.transfer_call", { result, reason }, idempotencyKey);
      return json({ ...result, ok: true, say: "Let me put you through now — one moment." });
    }

    return toolError("Unknown tool", "Sorry, I can't do that on this call.", 400);
  } catch (err) {
    console.error("[voice-tools] failed", String(err));
    return toolError(
      err instanceof Error ? err.message : "Unexpected error",
      "Sorry, something went wrong — I'll have a colleague call you back.",
      500,
    );
  }
});
