import { escapeHtml, maskContact } from "../_shared/html-escape.ts";
import { recordAdAttribution } from "../_shared/adAttribution.ts";
import { isTrustedCaller, isWorkspaceMember } from "../_shared/trusted-caller.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { sanitizeString, isValidEmail, sanitizeTags, safeErrorResponse } from "../_shared/validation.ts";
import { normalizePhoneE164 } from "../_shared/phone.ts";
import { upsertCanonicalContact, linkLeadToContact, recordContactTimeline } from "../_shared/canonicalContact.ts";
import { isAfarhomeEnquiry, processAfarhomeEnquiry } from "../_shared/afarhomeIntake.ts";
import { dispatchTriggerEvent } from "../_shared/triggerDispatch.ts";
import { routeLeadToFolders } from "../_shared/leadFolders.ts";


const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};


Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    const body = await req.json();

    // ---------------------------------------------------------------
    // Spam protection for public form submissions (honeypot, timing,
    // per-IP rate limit, disposable email blocking). Only applies when
    // the submission comes from a stored form (body.form_id present).
    // ---------------------------------------------------------------
    const spamFormId = typeof body.form_id === "string" ? body.form_id : null;
    if (spamFormId) {
      const { data: spamForm } = await supabase
        .from("forms")
        .select("settings")
        .eq("id", spamFormId)
        .maybeSingle();

      const spam = (spamForm?.settings as any)?.spam ?? {};
      const honeypotOn = spam.honeypot !== false;
      const minSeconds = Number(spam.min_seconds ?? 2);
      const rateLimit = Number(spam.rate_limit_per_hour ?? 20);
      const blockDisposable = spam.block_disposable_email === true;

      const rejected = (reason: string) => {
        console.warn("[capture-lead] spam rejected:", reason, spamFormId);
        return new Response(JSON.stringify({ error: "Submission rejected" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      };

      if (honeypotOn && typeof body.hp_field === "string" && body.hp_field.trim() !== "") {
        return rejected("honeypot");
      }

      const elapsed = Number(body.elapsed_ms);
      if (minSeconds > 0 && Number.isFinite(elapsed) && elapsed < minSeconds * 1000) {
        return rejected("too_fast");
      }

      if (blockDisposable) {
        const domain = String(body.email ?? "").split("@")[1]?.toLowerCase() ?? "";
        const disposable = [
          "mailinator.com", "guerrillamail.com", "10minutemail.com", "tempmail.com",
          "temp-mail.org", "yopmail.com", "trashmail.com", "sharklasers.com",
          "getnada.com", "dispostable.com", "fakeinbox.com", "throwawaymail.com",
        ];
        if (domain && disposable.includes(domain)) return rejected("disposable_email");
      }

      if (rateLimit > 0) {
        const ip =
          req.headers.get("x-forwarded-for")?.split(",")[0].trim() ||
          req.headers.get("cf-connecting-ip") ||
          "unknown";
        const digest = await crypto.subtle.digest(
          "SHA-256",
          new TextEncoder().encode(`${spamFormId}:${ip}`),
        );
        const ipHash = Array.from(new Uint8Array(digest))
          .map((b) => b.toString(16).padStart(2, "0"))
          .join("");
        const since = new Date(Date.now() - 3600_000).toISOString();

        const { count } = await supabase
          .from("form_rate_limit")
          .select("id", { count: "exact", head: true })
          .eq("form_id", spamFormId)
          .eq("ip_hash", ipHash)
          .gte("created_at", since);

        if ((count ?? 0) >= rateLimit) {
          return new Response(
            JSON.stringify({ error: "Too many submissions. Please try again later." }),
            { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } },
          );
        }

        await supabase.from("form_rate_limit").insert({ form_id: spamFormId, ip_hash: ipHash });
      }
    }


    const email = sanitizeString(body.email, 255);
    if (!email || !isValidEmail(email)) {
      return new Response(JSON.stringify({ error: "Valid email is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const full_name = sanitizeString(body.full_name, 100);
    const rawPhone = sanitizeString(body.phone, 30);
    const phone = rawPhone ? normalizePhoneE164(rawPhone) : null;
    if (rawPhone && !phone) {
      return new Response(JSON.stringify({ error: "Invalid phone format. Use international format like +447517327597." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const source = sanitizeString(body.source, 100);
    const notes = sanitizeString(body.notes, 1000);
    const tags = sanitizeTags(body.tags);
    const meta = typeof body.meta === "object" && body.meta !== null ? body.meta : {};

    // SMS consent (Twilio A2P compliance). Only persist when the visitor
    // explicitly checked the box on the originating form.
    const smsConsent = body.sms_consent === true;
    const smsConsentText = smsConsent ? sanitizeString(body.sms_consent_text, 2000) : null;
    const smsConsentSource = smsConsent ? sanitizeString(body.sms_consent_source, 200) : null;
    const smsConsentTimestamp = smsConsent
      ? (typeof body.sms_consent_timestamp === "string" ? body.sms_consent_timestamp : new Date().toISOString())
      : null;

    // Lead destination config from funnel step
    const leadDest = typeof body.lead_destination === "object" && body.lead_destination !== null ? body.lead_destination : {};
    const destTags: string[] = Array.isArray(leadDest.apply_tags) ? leadDest.apply_tags : [];
    const destSource = sanitizeString(leadDest.source, 100);
    const destPipelineStage = sanitizeString(leadDest.pipeline_stage, 50) || "new_lead";
    const destFolderName = sanitizeString(leadDest.folder_name ?? body.folder_name, 100);

    // Campaign/funnel names from meta
    const campaignName = sanitizeString(body.campaign_name || meta.campaign_name, 200);
    const funnelName = sanitizeString(body.funnel_name || meta.funnel_name, 200);

    let ownerId: string | null = null;
    // Set only when the request carries a real signed-in session.
    let signedInCallerId: string | null = null;
    const authHeader = req.headers.get("Authorization");
    if (authHeader) {
      const token = authHeader.replace("Bearer ", "");
      const { data: { user } } = await supabase.auth.getUser(token);
      if (user) { ownerId = user.id; signedInCallerId = user.id; }
    }

    // Prefer the workspace explicitly provided by the public form/funnel.
    // Fallback to the authenticated user's first workspace, then to the first profile.
    let workspaceId: string | null =
      typeof body.workspace_id === "string" && body.workspace_id ? body.workspace_id : null;

    if (!workspaceId && ownerId) {
      const { data: membership } = await supabase
        .from("workspace_members")
        .select("workspace_id")
        .eq("user_id", ownerId)
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();
      if (membership) workspaceId = membership.workspace_id;
    }

    if (!workspaceId) {
      // Last-resort fallback for legacy single-tenant calls
      const { data: firstProfile } = await supabase
        .from("profiles")
        .select("id")
        .order("created_at", { ascending: true })
        .limit(1)
        .single();
      if (firstProfile) {
        ownerId = ownerId ?? firstProfile.id;
        const { data: membership } = await supabase
          .from("workspace_members")
          .select("workspace_id")
          .eq("user_id", firstProfile.id)
          .order("created_at", { ascending: true })
          .limit(1)
          .maybeSingle();
        if (membership) workspaceId = membership.workspace_id;
      }
    }

    if (!workspaceId) {
      return new Response(JSON.stringify({ error: "No workspace found" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Ensure ownerId is set (fallback to workspace owner)
    if (!ownerId) {
      const { data: ws } = await supabase
        .from("workspaces")
        .select("owner_user_id")
        .eq("id", workspaceId)
        .maybeSingle();
      ownerId = ws?.owner_user_id ?? null;
    }
    const normalizedEmail = email.toLowerCase();

    // A signed-in member of this workspace (or a backend function) may edit an
    // existing lead. A public form visitor may only add what is missing: they
    // can never overwrite details someone else's lead already has.
    const trustedEditor = (await isTrustedCaller(req, supabase)) ||
      (!!signedInCallerId && await isWorkspaceMember(supabase, signedInCallerId, workspaceId));
    const LEAD_MATCH_COLUMNS = "id, tags, user_id, full_name, phone, email, notes, campaign_name, funnel_name";
    const publicLeadPatch = (current: any) => {
      const blank = (v: unknown) => v === null || v === undefined || String(v).trim() === "";
      const samePhone = !!phone && current?.phone === phone;
      const stamp = new Date().toISOString().slice(0, 10);
      return {
        ...(full_name && blank(current?.full_name) ? { full_name } : {}),
        ...(phone && blank(current?.phone) ? { phone } : {}),
        ...(blank(current?.email) ? { email: normalizedEmail } : {}),
        ...(notes
          ? { notes: blank(current?.notes) ? notes : `${String(current.notes)}\n\n[${stamp}] ${notes}`.slice(-5000) }
          : {}),
        ...(campaignName && blank(current?.campaign_name) ? { campaign_name: campaignName } : {}),
        ...(funnelName && blank(current?.funnel_name) ? { funnel_name: funnelName } : {}),
        // Consent is only recorded for the number already on the lead, or one being added.
        ...(smsConsent && (samePhone || blank(current?.phone))
          ? {
              sms_consent: true,
              sms_consent_text: smsConsentText,
              sms_consent_timestamp: smsConsentTimestamp,
              sms_consent_source: smsConsentSource,
            }
          : {}),
      };
    };

    // Deduplicate by email first, then by phone if no email match.
    // Phone lookup is workspace-wide (not user-scoped) to avoid colliding
    // with the (user_id, phone) unique constraint on a lead owned by another rep.
    let existing: any = null;

    const { data: emailMatch } = await supabase
      .from("leads")
      .select(LEAD_MATCH_COLUMNS)
      .eq("workspace_id", workspaceId)
      .ilike("email", normalizedEmail)
      .maybeSingle();

    existing = emailMatch;
    if (existing?.user_id) ownerId = existing.user_id;

    if (!existing && phone) {
      const { data: phoneMatch } = await supabase
        .from("leads")
        .select(LEAD_MATCH_COLUMNS)
        .eq("workspace_id", workspaceId)
        .eq("phone", phone)
        .maybeSingle();

      if (phoneMatch) {
        existing = phoneMatch;
        ownerId = phoneMatch.user_id ?? ownerId;
      }
    }

    let leadId: string;
    const now = new Date().toISOString();
    const allTags = Array.from(new Set([...tags, ...destTags]));
    const newTags = allTags.length > 0 ? allTags : ["website-signup"];
    const finalSource = destSource || source || "Landing Page";

    // --- Round-robin assignment (only for brand-new leads) ---
    let assignedOwnerId: string | null = null;
    if (!existing) {
      try {
        const { data: rrUserId } = await supabase.rpc("assign_next_round_robin", {
          _workspace_id: workspaceId,
        });
        if (rrUserId && typeof rrUserId === "string") {
          assignedOwnerId = rrUserId;
        }
      } catch (rrErr) {
        console.error("Round-robin assignment failed:", rrErr);
      }
    }
    // Fallback: assign to owner if round-robin disabled or unavailable
    const notifyUserId = assignedOwnerId || ownerId;

    if (existing) {
      const mergedTags = Array.from(new Set([...(existing.tags || []), ...newTags]));
      const { error } = await supabase
        .from("leads")
        .update(trustedEditor ? {
          updated_at: now,
          last_activity_at: now,
          tags: mergedTags,
          ...(full_name ? { full_name } : {}),
          ...(phone ? { phone } : {}),
          ...(notes ? { notes } : {}),
          ...(campaignName ? { campaign_name: campaignName } : {}),
          ...(funnelName ? { funnel_name: funnelName } : {}),
          // Backfill email if the existing lead had none
          ...(normalizedEmail ? { email: normalizedEmail } : {}),
          // Only upgrade SMS consent — never downgrade or overwrite opt-out.
          ...(smsConsent
            ? {
                sms_consent: true,
                sms_consent_text: smsConsentText,
                sms_consent_timestamp: smsConsentTimestamp,
                sms_consent_source: smsConsentSource,
              }
            : {}),
        } : {
          updated_at: now,
          last_activity_at: now,
          tags: mergedTags,
          ...publicLeadPatch(existing),
        })
        .eq("id", existing.id)
        .eq("workspace_id", workspaceId);
      if (error) throw error;
      leadId = existing.id;
    } else {
      const { data: newLead, error } = await supabase
        .from("leads")
        .insert({
          user_id: ownerId,
          workspace_id: workspaceId,
          full_name: full_name || null,
          email: normalizedEmail,
          phone: phone || null,
          source: finalSource,
          status: "New",
          score: 10,
          tags: newTags,
          notes: notes || null,
          last_activity_at: now,
          pipeline_stage: destPipelineStage,
          campaign_name: campaignName || null,
          funnel_name: funnelName || null,
          assigned_owner_id: assignedOwnerId,
          sms_consent: smsConsent,
          sms_consent_text: smsConsentText,
          sms_consent_timestamp: smsConsentTimestamp,
          sms_consent_source: smsConsentSource,
        })
        .select("id")
        .single();

      if (error) {
        // Race-condition recovery: if (user_id, phone) collided, merge into existing lead.
        if ((error as any).code === "23505" && phone) {
          const { data: collidedLead } = await supabase
            .from("leads")
            .select(LEAD_MATCH_COLUMNS)
            .eq("workspace_id", workspaceId)
            .eq("phone", phone)
            .maybeSingle();
          if (!collidedLead) throw error;
          const mergedTags = Array.from(new Set([...(collidedLead.tags || []), ...newTags]));
          await supabase
            .from("leads")
            .update(trustedEditor ? {
              updated_at: now,
              last_activity_at: now,
              tags: mergedTags,
              ...(full_name ? { full_name } : {}),
              ...(notes ? { notes } : {}),
              ...(campaignName ? { campaign_name: campaignName } : {}),
              ...(funnelName ? { funnel_name: funnelName } : {}),
              ...(normalizedEmail ? { email: normalizedEmail } : {}),
            } : {
              updated_at: now,
              last_activity_at: now,
              tags: mergedTags,
              ...publicLeadPatch(collidedLead),
            })
            .eq("id", collidedLead.id)
            .eq("workspace_id", workspaceId);
          leadId = collidedLead.id;
        } else {
          throw error;
        }
      } else {
        leadId = newLead.id;
      }
    }

    await recordAdAttribution(supabase, {
      workspaceId, leadId, name: full_name || null, email: normalizedEmail,
      utm: meta as Record<string, unknown>, landingPage: (meta as any)?.page ?? null,
    });

    // --- Canonical CRM contact (one person per workspace) ---
    let canonicalContactId: string | null = null;
    try {
      canonicalContactId = await upsertCanonicalContact(supabase, {
        workspaceId,
        email: normalizedEmail,
        phone: phone || null,
        fullName: full_name || null,
        source: finalSource,
        attribution: {
          source: finalSource,
          campaign: campaignName || null,
          funnel: funnelName || null,
          page: (meta as any)?.page ?? null,
          referrer: (meta as any)?.referrer ?? null,
          utm_source: (meta as any)?.utm_source ?? null,
          utm_medium: (meta as any)?.utm_medium ?? null,
          utm_campaign: (meta as any)?.utm_campaign ?? null,
          utm_content: (meta as any)?.utm_content ?? null,
          utm_term: (meta as any)?.utm_term ?? null,
        },
        sourceTable: "leads",
        sourceRecordId: leadId,
      });
      if (canonicalContactId) {
        await linkLeadToContact(supabase, leadId, canonicalContactId);
        await recordContactTimeline(supabase, {
          workspaceId,
          contactId: canonicalContactId,
          activityType: "lead_captured",
          title: "Lead captured",
          description: finalSource,
          source: finalSource,
          externalEventId: `lead:${leadId}`,
          meta: { lead_id: leadId },
        });
      }
    } catch (contactErr) {
      console.error("[capture-lead] canonical contact failed:", String(contactErr));
    }

    // Log activity
    await supabase.from("lead_activities").insert({
      lead_id: leadId,
      user_id: ownerId,
      workspace_id: workspaceId,
      type: "form_submit",
      meta: meta,
    });

    // --- AfarHome enquiry intake (custom fields, dynamic tags, opportunity) ---
    if (isAfarhomeEnquiry(newTags, body.afarhome)) {
      const formData = (typeof body.form_data === "object" && body.form_data !== null ? body.form_data : {}) as Record<string, unknown>;
      const extraFields = (typeof body.fields === "object" && body.fields !== null ? body.fields : {}) as Record<string, unknown>;
      const pick = (k: string) => sanitizeString(formData[k] ?? extraFields[k] ?? (meta as any)[k], 2000);
      await processAfarhomeEnquiry(supabase, {
        workspaceId,
        leadId,
        contactId: canonicalContactId,
        ownerId,
        fullName: full_name || null,
        email: normalizedEmail,
        phone: phone || null,
        fields: {
          country_of_residence: pick("country_of_residence"),
          service_interest: pick("service_interest"),
          service_location: pick("service_location"),
          service_urgency: pick("service_urgency"),
          enquiry_details: pick("enquiry_details"),
          preferred_channel: pick("preferred_channel"),
          enquiry_date: pick("enquiry_date") || now.slice(0, 10),
          marketing_consent: formData["marketing_consent"] === true || formData["marketing_consent"] === "true",
        },
      });
    }


    // --- Auto-route to folders (explicit → rules → workspace default → Uncategorized) ---
    await routeLeadToFolders(supabase, {
      workspaceId,
      leadId,
      ownerId: ownerId as string,
      folderId: sanitizeString((leadDest as any).folder_id, 64) || null,
      folderName: destFolderName || null,
      source: finalSource,
      campaignName,
      funnelName,
      tags: newTags,
    });

    // --- Record form submission (so forms.submission_count trigger fires) ---
    const formId = sanitizeString(body.form_id, 64);
    if (formId) {
      try {
        const submissionData =
          typeof body.form_data === "object" && body.form_data !== null
            ? body.form_data
            : {
                full_name,
                email: normalizedEmail,
                phone,
                ...(typeof body.fields === "object" && body.fields !== null ? body.fields : {}),
              };
        const { error: submissionErr } = await supabase.from("form_submissions").insert({
          form_id: formId,
          workspace_id: workspaceId,
          lead_id: leadId,
          contact_id: canonicalContactId,
          processing_status: canonicalContactId ? "completed" : "received",
          processed_at: new Date().toISOString(),
          data: submissionData,
        });

        if (submissionErr) {
          console.error("[capture-lead] form_submissions insert failed:", submissionErr);
        }
      } catch (submissionExc) {
        console.error("[capture-lead] form_submissions insert exception:", submissionExc);
      }
    }

    // --- New lead notification (only for brand-new leads, only to assigned rep) ---
    if (!existing) {
      const leadName = full_name || normalizedEmail;

      await supabase.from("notifications").insert({
        workspace_id: workspaceId,
        user_id: notifyUserId,
        title: `New lead: ${leadName}`,
        body: `${normalizedEmail}${finalSource ? ` via ${finalSource}` : ""}${assignedOwnerId ? " (assigned to you)" : ""}`,
        type: "new_lead",
        meta: { lead_id: leadId, email: normalizedEmail, source: finalSource, assigned_owner_id: assignedOwnerId },
      });

      try {
        const resendKey = Deno.env.get("RESEND_API_KEY");
        const emailFrom = Deno.env.get("EMAIL_FROM") || "NexusFlo24 <noreply@nexusflo24.com>";

        if (resendKey) {
          const { data: ownerProfile } = await supabase
            .from("profiles")
            .select("email, full_name")
            .eq("id", notifyUserId)
            .single();

          if (ownerProfile?.email) {
            const dashUrl = `https://nexusflo24.lovable.app/dashboard/${workspaceId}/leads`;
            await fetch("https://api.resend.com/emails", {
              method: "POST",
              headers: {
                Authorization: `Bearer ${resendKey}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                from: emailFrom,
                to: [ownerProfile.email],
                subject: `🎯 New Lead: ${leadName}`,
                html: `
                  <div style="font-family:Inter,sans-serif;max-width:520px;margin:0 auto;padding:32px 24px;background:#fff;">
                    <div style="text-align:center;margin-bottom:24px;">
                      <h2 style="color:#0B1F3B;margin:0 0 4px;">New Lead Captured!</h2>
                      <p style="color:#666;margin:0;font-size:14px;">Someone just signed up through your funnel.</p>
                    </div>
                    <div style="background:#f8f9fa;border-radius:8px;padding:16px;margin-bottom:24px;">
                      <table style="width:100%;font-size:14px;color:#333;">
                        <tr><td style="padding:4px 8px;font-weight:600;">Name</td><td style="padding:4px 8px;">${escapeHtml(full_name || "—")}</td></tr>
                        <tr><td style="padding:4px 8px;font-weight:600;">Email</td><td style="padding:4px 8px;">${escapeHtml(normalizedEmail)}</td></tr>
                        ${phone ? `<tr><td style="padding:4px 8px;font-weight:600;">Phone</td><td style="padding:4px 8px;">${escapeHtml(phone)}</td></tr>` : ""}
                        <tr><td style="padding:4px 8px;font-weight:600;">Source</td><td style="padding:4px 8px;">${escapeHtml(finalSource)}</td></tr>
                        <tr><td style="padding:4px 8px;font-weight:600;">Pipeline</td><td style="padding:4px 8px;">${escapeHtml(destPipelineStage)}</td></tr>
                      </table>
                    </div>
                    <div style="text-align:center;">
                      <a href="${dashUrl}" style="display:inline-block;background:#0B1F3B;color:#D4AF37;padding:10px 24px;border-radius:6px;text-decoration:none;font-weight:600;font-size:14px;">View in CRM →</a>
                    </div>
                    <p style="text-align:center;color:#999;font-size:12px;margin-top:24px;">NexusFlo24 • AI-Powered Marketing Automation</p>
                  </div>
                `,
              }),
            });
          }
        }
      } catch (emailErr) {
        console.error("Email notification failed:", emailErr);
      }
    }

    // --- Fire enrolment triggers (Automations + Workflows, one dispatcher) ---
    {
      const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
      const svcKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

      const capturedFunnelId = (meta as any)?.funnel_id || null;
      const capturedFormId = (meta as any)?.formId || (meta as any)?.form_id || null;

      // Tags actually newly applied to this lead (vs already present on the existing record)
      const previousTags = (existing?.tags || []) as string[];
      const addedTags = newTags.filter((t) => !previousTags.some((p) => String(p).toLowerCase() === String(t).toLowerCase()));

      const fire = async (eventType: string, eventConfig: Record<string, unknown>) => {
        try {
          await dispatchTriggerEvent({
            supabase,
            supabaseUrl,
            serviceKey: svcKey,
            workspaceId,
            leadIds: [leadId],
            eventType,
            eventConfig,
          });
        } catch (e) {
          console.error(`[capture-lead] trigger ${eventType} failed:`, e);
        }
      };

      // 1) new_lead — only for genuinely new leads
      if (!existing) await fire("new_lead", { funnel_id: capturedFunnelId });

      // 2) form_submitted — fires for both new and returning leads
      await fire("form_submitted", { form_id: capturedFormId, funnel_id: capturedFunnelId });

      // 3) lead_tagged + tag_added — for each newly applied tag
      for (const tag of addedTags) {
        await fire("lead_tagged", { tag });
        await fire("tag_added", { tag });
      }

      // 4) Triggered campaigns — only for genuinely new leads
      if (!existing) {
        try {
          const { data: triggeredCampaigns } = await supabase
            .from("campaigns")
            .select("id")
            .eq("workspace_id", workspaceId)
            .eq("campaign_mode", "triggered")
            .eq("status", "active")
            .contains("trigger_config", { type: "new_lead" });

          if (triggeredCampaigns && triggeredCampaigns.length > 0) {
            const execCampaignUrl = `${supabaseUrl}/functions/v1/execute-campaign`;
            for (const camp of triggeredCampaigns) {
              try {
                await fetch(execCampaignUrl, {
                  method: "POST",
                  headers: { "Content-Type": "application/json", Authorization: `Bearer ${svcKey}` },
                  body: JSON.stringify({ campaign_id: camp.id, lead_ids: [leadId] }),
                });
              } catch (e) {
                console.error(`Failed to trigger campaign ${camp.id}:`, e);
              }
            }
          }
        } catch (campErr) {
          console.error("[capture-lead] campaign trigger error:", campErr);
        }
      }
    }


    return new Response(JSON.stringify({ ok: true, leadId, updated: !!existing }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    const anyErr = err as any;
    if (anyErr?.code === "23505") {
      const msg = String(anyErr?.message || "");
      const isPhone = /phone/i.test(msg);
      return new Response(
        JSON.stringify({
          error: isPhone ? "duplicate_phone" : "duplicate_email",
          message: isPhone
            ? "A lead with this phone number already exists."
            : "A lead with this email already exists.",
        }),
        { status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }
    return new Response(JSON.stringify({ error: safeErrorResponse(err) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
