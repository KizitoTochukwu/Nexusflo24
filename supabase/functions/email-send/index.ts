import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { trackingSig } from "../_shared/tracking-sig.ts";
import { formatEmailBody, wrapEmailTemplate } from "../_shared/email-layout.ts";
import { deductCredit, addCredits } from "../_shared/credit-guard.ts";
import { resolveChannelCredentials } from "../_shared/channel-credentials.ts";
import { blocksToHtml, parseBlocksFromMessage } from "../_shared/email-blocks.ts";
import { isCredentialError, notifyCredentialFailure } from "../_shared/credential-alert.ts";
import { resolveSenderProfile } from "../_shared/sender-resolver.ts";
import { logCommunicationUsage, getDeductionAmount } from "../_shared/usage-logger.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

async function sendResend(apiKey: string, from: string, to: string, subject: string, html: string, replyTo?: string) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [to], subject, html, ...(replyTo ? { reply_to: replyTo } : {}) }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.message || `Resend error: ${res.status}`);
  return { messageId: data.id };
}

async function sendSendgrid(apiKey: string, fromEmail: string, fromName: string, to: string, subject: string, html: string, replyTo?: string) {
  // Optional Reply-To: accept "email", "Name <email>" or full "Name <email>" formats
  let replyToObj: { email: string; name?: string } | undefined;
  if (replyTo) {
    const m = replyTo.match(/^\s*(.*?)\s*<([^>]+)>\s*$/);
    replyToObj = m ? { name: m[1] || undefined, email: m[2] } : { email: replyTo };
  }
  const body = {
    personalizations: [{ to: [{ email: to }] }],
    from: { email: fromEmail, name: fromName || undefined },
    ...(replyToObj ? { reply_to: replyToObj } : {}),
    subject,
    content: [{ type: "text/html", value: html }],
  };
  const res = await fetch("https://api.sendgrid.com/v3/mail/send", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    let detail = "";
    try { const j = await res.json(); detail = j?.errors?.[0]?.message || JSON.stringify(j); }
    catch { detail = await res.text().catch(() => ""); }
    throw new Error(`SendGrid error ${res.status}: ${detail}`);
  }
  // SendGrid returns 202 Accepted with X-Message-Id header
  const messageId = res.headers.get("x-message-id") || crypto.randomUUID();
  return { messageId };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  // Credits are only earned once the provider accepts the message. Anything
  // that fails before that must return the credit.
  const hold = { workspaceId: "", amount: 0, held: false };
  const releaseCreditHold = async (reason: string) => {
    if (!hold.held || hold.amount <= 0) return;
    hold.held = false;
    try { await addCredits(hold.workspaceId, "email", hold.amount, `refund:${reason}`); }
    catch (err) { console.error("email-send: failed to release credit hold", err); }
  };

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const token = authHeader.replace("Bearer ", "");
    const isServiceRole = token === serviceRoleKey;

    const body = await req.json();
    const { workspaceId, to, html, templateSettings } = body;
    // Subject is optional now — auto-fill so multi-channel campaigns and
    // legacy automations don't fail just because the user left it blank.
    const subject: string = (body.subject && String(body.subject).trim())
      ? String(body.subject)
      : "Message from NexusFlo24";

    if (!workspaceId || !to || !html) {
      return new Response(JSON.stringify({ error: "Missing required fields: workspaceId, to, html" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const adminClient = createClient(Deno.env.get("SUPABASE_URL")!, serviceRoleKey);

    // If called with service role key (internal/campaign calls), skip user auth
    let callerUserId: string | undefined;
    if (!isServiceRole) {
      const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
        global: { headers: { Authorization: authHeader } },
      });

      const { data: { user }, error: userErr } = await supabase.auth.getUser();
      if (userErr || !user) {
        return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      callerUserId = user.id;

      const { data: isMember } = await adminClient.rpc("is_workspace_member", { _user_id: user.id, _workspace_id: workspaceId });
      if (!isMember) {
        return new Response(JSON.stringify({ error: "Access denied" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
    }

    // Preview / test sends: skip credits + tracking + recipient-side rewriting.
    // These are user-initiated tests from the editor (not service-role driven),
    // and we still log them to email_logs for visibility.
    const isPreview = templateSettings && (templateSettings as any).preview === true;

    // Check and deduct credits — only skip if (a) preview, or
    // (b) service-role + skipCredits + workspace owner is admin
    const skipCredits = body.skipCredits;
    // skipCredits is only honoured for internal service-role calls where the
    // caller (automation/workflow engine) has already taken the charge.
    const shouldDeductCredits = !isPreview && !(isServiceRole && skipCredits);
    const senderProfileId: string | null = (body as any).sender_profile_id || null;
    let resolvedSender: any = null;
    try {
      resolvedSender = await resolveSenderProfile(workspaceId, "email", senderProfileId);
    } catch (e: any) {
      return new Response(JSON.stringify({ error: e.message || "Invalid sender profile" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    const deductAmount = shouldDeductCredits ? await getDeductionAmount("email", null) : 0;
    if (shouldDeductCredits) {
      const creditResult = await deductCredit(workspaceId, "email", undefined, callerUserId, deductAmount);
      if (!creditResult.allowed) {
        return new Response(JSON.stringify({ error: creditResult.error || "Insufficient email credits" }), { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      hold.workspaceId = workspaceId;
      hold.amount = creditResult.unlimited ? 0 : deductAmount;
      hold.held = hold.amount > 0;
    }

    // Resolve credentials: workspace-specific → platform ENV fallback.
    // Platform fallback auto-detects provider — Resend preferred when present,
    // otherwise SendGrid if SENDGRID_API_KEY is set.
    const platformResendKey = Deno.env.get("RESEND_API_KEY");
    const platformSendgridKey = Deno.env.get("SENDGRID_API_KEY");
    const platformProvider = platformResendKey ? "resend" : (platformSendgridKey ? "sendgrid" : "resend");
    const platformApiKey = platformResendKey || platformSendgridKey;
    const creds = await resolveChannelCredentials(workspaceId, "email", {
      provider: platformProvider,
      api_key: platformApiKey,
      from_email: Deno.env.get("EMAIL_FROM") || "noreply@nexusflo24.com",
      from_name: "NexusFlo24",
    });

    if (creds.source === "none" || !creds.config.api_key) {
      await releaseCreditHold("not_configured");
      return new Response(JSON.stringify({ error: "Email provider not configured. Contact platform admin or set up your own in Settings → Channels." }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const apiKey = creds.config.api_key;
    const provider = (creds.config.provider || "resend").toLowerCase();
    // Sender profile overrides workspace channel settings when provided + approved
    const fromEmail = resolvedSender?.detail?.from_email || creds.config.from_email || "noreply@nexusflo24.com";
    const fromName = resolvedSender?.detail?.from_name || creds.config.from_name || "NexusFlo24";
    const from = `${fromName} <${fromEmail}>`;

    // Defensive: catch provider/key mismatch (e.g. provider switched to SendGrid
    // but stored key is still a Resend `re_...`) before the provider returns 401.
    if (provider === "sendgrid" && !apiKey.startsWith("SG.")) {
      const msg = "Stored email API key doesn't match the selected provider (SendGrid). Re-enter your SendGrid API key in Settings → Channels.";
      await releaseCreditHold("provider_mismatch");
      try { await adminClient.from("email_logs").insert({ workspace_id: workspaceId, to_email: to, from_email: fromEmail, subject, direction: "outbound", status: "failed", error: msg, lead_id: (body.leadId || body.lead_id || null) }); } catch (_) {}
      return new Response(JSON.stringify({ success: false, error: msg }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    if (provider === "resend" && !apiKey.startsWith("re_")) {
      const msg = "Stored email API key doesn't match the selected provider (Resend). Re-enter your Resend API key in Settings → Channels.";
      await releaseCreditHold("provider_mismatch");
      try { await adminClient.from("email_logs").insert({ workspace_id: workspaceId, to_email: to, from_email: fromEmail, subject, direction: "outbound", status: "failed", error: msg, lead_id: (body.leadId || body.lead_id || null) }); } catch (_) {}
      return new Response(JSON.stringify({ success: false, error: msg }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }


    // Inject tracking pixel and rewrite links for tracking
    const baseUrl = Deno.env.get("SUPABASE_URL")!;

    // Try to extract lead_id and campaign_id from request body for tracking
    const leadId = body.leadId || body.lead_id || "";
    const campaignId = body.campaignId || body.campaign_id || "";

    // Format and wrap in branded template with optional user settings.
    // The body may be either: (a) a JSON array of visual-editor blocks, or
    // (b) plain text / inline HTML. Detect and render accordingly so blocks
    // never leak into the inbox as raw JSON.
    const ts = templateSettings as Record<string, any> | undefined;
    const appBaseUrl = "https://nexusflo24.lovable.app";
    const unsubUrl = leadId && workspaceId
      ? `${appBaseUrl}/unsubscribe?lid=${leadId}&wid=${workspaceId}&sig=${await trackingSig(String(leadId), String(workspaceId), "unsubscribe")}`
      : undefined;
    const blocks = parseBlocksFromMessage(html);
    const renderedBody = blocks ? blocksToHtml(blocks) : formatEmailBody(html);
    let trackedHtml = wrapEmailTemplate(renderedBody, {
      ...(ts || {}),
      unsubUrl,
    });

    if (leadId && workspaceId && !isPreview) {
      // Signed so only links we generated can record activity or start follow-ups.
      const trackSig = await trackingSig(String(leadId), String(workspaceId), campaignId ? String(campaignId) : null);
      // Rewrite <a href="..."> links to go through track-click
      trackedHtml = trackedHtml.replace(
        /<a\s+([^>]*?)href=["']([^"']+)["']([^>]*?)>/gi,
        (_match: string, before: string, href: string, after: string) => {
          // Skip mailto: and tel: and tracking URLs and unsubscribe URLs
          if (href.startsWith("mailto:") || href.startsWith("tel:") || href.includes("track-click") || href.includes("track-open") || href.includes("unsubscribe")) {
            return `<a ${before}href="${href}"${after}>`;
          }
          const trackUrl = `${baseUrl}/functions/v1/track-click?lid=${leadId}&wid=${workspaceId}&url=${encodeURIComponent(href)}${campaignId ? `&cid=${campaignId}` : ""}&sig=${trackSig}`;
          return `<a ${before}href="${trackUrl}"${after}>`;
        }
      );

      // Append tracking pixel before </body> or at end
      const pixelUrl = `${baseUrl}/functions/v1/track-open?lid=${leadId}&wid=${workspaceId}${campaignId ? `&cid=${campaignId}` : ""}&sig=${trackSig}`;
      const pixel = `<img src="${pixelUrl}" width="1" height="1" alt="" style="display:none;" />`;

      if (trackedHtml.includes("</body>")) {
        trackedHtml = trackedHtml.replace("</body>", `${pixel}</body>`);
      } else {
        trackedHtml += pixel;
      }
    }

    // Strip any unresolved {{token}} from subject + body so recipients never see literals.
    const stripTokens = (s: string) => s.replace(/\{\{\s*[a-zA-Z_][a-zA-Z0-9_]*\s*(?:\|[^}]*)?\s*\}\}/g, "");
    const cleanSubject = stripTokens(subject);
    trackedHtml = stripTokens(trackedHtml);
    const finalSubject = isPreview ? `[TEST] ${cleanSubject}` : cleanSubject;
    const replyTo = body.replyTo || creds.config.reply_to || "NexusFlo24 Support <support@nexusflo24.com>";

    let result: { messageId: string };
    try {
      if (provider === "sendgrid") {
        result = await sendSendgrid(apiKey, fromEmail, fromName, to, finalSubject, trackedHtml, replyTo);
      } else {
        result = await sendResend(apiKey, from, to, finalSubject, trackedHtml, replyTo);
      }
    } catch (sendErr: any) {
      const errorMessage = sendErr?.message || "Failed to send email";
      console.error(`email-send ${provider} error:`, errorMessage);
      // Alert workspace owner if this is a credential failure
      if (isCredentialError("email", errorMessage)) {
        await notifyCredentialFailure({
          workspaceId,
          channel: "email",
          errorMessage,
          meta: { provider, source: "email-send" },
        });
      }
      await releaseCreditHold("provider_rejected");
      // Log the FAILED send so it appears in email_logs / dashboards
      try {
        await adminClient.from("email_logs").insert({
          workspace_id: workspaceId,
          to_email: to,
          from_email: fromEmail,
          subject: isPreview ? `[TEST] ${cleanSubject}` : cleanSubject,
          direction: "outbound",
          status: "failed",
          error: errorMessage,
          lead_id: leadId || null,
        });
        // Mirror into email_send_log — the source of truth for delivery
        // dashboards (email_logs alone left the analytics blank).
        await adminClient.from("email_send_log").insert({
          message_id: `app-${crypto.randomUUID()}`,
          template_name: "app-email",
          recipient_email: to,
          status: "failed",
          error_message: errorMessage,
          metadata: { workspace_id: workspaceId, lead_id: leadId || null, source: "email-send", preview: isPreview },
        });
        if (!isPreview) {
          await logCommunicationUsage({
            workspaceId, channel: "email",
            senderProfileId: resolvedSender?.profile?.id || null,
            messageId: null, country: null,
            creditsDeducted: 0, status: "failed",
          });
        }
      } catch (_) { /* ignore logging errors */ }

      return new Response(
        JSON.stringify({ success: false, error: errorMessage }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    hold.held = false; // provider accepted — the credit is earned
    // Log outbound email (success)
    try {
      await adminClient.from("email_logs").insert({
        workspace_id: workspaceId,
        to_email: to,
        from_email: fromEmail,
        subject: isPreview ? `[TEST] ${cleanSubject}` : cleanSubject,
        direction: "outbound",
        status: "sent",
        provider_message_id: result.messageId,
        lead_id: leadId || null,
        sender_profile_id: resolvedSender?.profile?.id || null,
      });
      await adminClient.from("email_send_log").insert({
        message_id: result.messageId || `app-${crypto.randomUUID()}`,
        template_name: "app-email",
        recipient_email: to,
        status: "sent",
        metadata: { workspace_id: workspaceId, lead_id: leadId || null, source: "email-send", preview: isPreview },
      });

      if (!isPreview) {
        await logCommunicationUsage({
          workspaceId, channel: "email",
          senderProfileId: resolvedSender?.profile?.id || null,
          messageId: result.messageId, country: null,
          creditsDeducted: deductAmount, status: "sent",
        });
      }
    } catch (_) { /* ignore logging errors */ }

    return new Response(JSON.stringify({ success: true, messageId: result.messageId }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (err: any) {
    console.error("email-send error:", err);
    await releaseCreditHold("exception");
    return new Response(JSON.stringify({ success: false, error: err?.message || "Failed to send email" }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
});
