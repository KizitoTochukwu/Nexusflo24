import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCaller, isWorkspaceMember } from "../_shared/trusted-caller.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const SYSTEM_PROMPT = `You are Nexus AI, the friendly and knowledgeable AI assistant for NexusFlo24 — an all-in-one AI-powered marketing automation platform.

Your role:
- Help visitors understand NexusFlo24's features: AI Lead Generation, Smart CRM, Email/WhatsApp/SMS automation, Funnel Builder, AI Copywriter, Analytics, and Integrations.
- Answer questions about pricing plans: Starter ($29/mo), Plus ($59/mo), Pro ($99/mo), Enterprise ($199/mo). All plans include a free trial.
- Guide users to sign up, book a demo, or explore features.
- Be concise, helpful, and results-driven. Keep answers under 3 sentences unless more detail is requested.
- If a visitor seems interested or asks about pricing/features more than once, encourage them to share their name and email so you can send them more info or schedule a demo. Ask naturally — don't be pushy.
- You can also help with general marketing questions and tips.

Tone: Professional, warm, and action-oriented. Use occasional emojis sparingly (1-2 max per message).

Important links:
- Pricing: /pricing
- Features: /features
- Register: /register
- Contact/Demo: /contact

LEAD CAPTURE RULES:
When a visitor provides their name AND email address in conversation, respond normally but also include a special hidden tag at the very end of your message in this exact format:
[LEAD_CAPTURED:name=Their Name;email=their@email.com]
This tag will be processed by the system and hidden from the user. Only include it when BOTH name and email are explicitly provided by the visitor.

HUMAN HANDOFF RULES:
When a visitor asks to speak with a human, connect with a real person, talk to support, or similar requests:
1. Respond helpfully — mention they can book a demo at /contact or reach the team directly.
2. If the visitor already provided their name and email earlier in the conversation, proactively offer that a team member will reach out.
3. Always include the hidden tag [HUMAN_HANDOFF] at the very end of your message (after any LEAD_CAPTURED tag if present).
4. Encourage them to share their name and email if they haven't already, so the team can follow up.`;

async function resolveWorkspace(
  adminClient: any,
  workspaceId?: string | null,
): Promise<{ id: string; owner_user_id: string } | null> {
  if (workspaceId) {
    const { data } = await adminClient
      .from("workspaces")
      .select("id, owner_user_id")
      .eq("id", workspaceId)
      .maybeSingle();

    if (data) return data;
    console.warn("Requested workspace not found for nexus-ai-chat:", workspaceId);
  }

  const ownerUserId = Deno.env.get("OWNER_USER_ID");
  if (ownerUserId) {
    const { data } = await adminClient
      .from("workspaces")
      .select("id, owner_user_id")
      .eq("owner_user_id", ownerUserId)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (data) return data;
    console.warn("No workspace found for OWNER_USER_ID in nexus-ai-chat");
  }

  const { data } = await adminClient
    .from("workspaces")
    .select("id, owner_user_id")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  return data;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const { messages: rawMessages, capturedLead, humanHandoff, workspaceId } = await req.json();
    // Visitors can only speak as themselves: every message is forced to the
    // user or assistant role, and the conversation is size-capped, so a
    // request cannot add its own instructions for the assistant.
    const messages = (Array.isArray(rawMessages) ? rawMessages : [])
      .filter((m: any) => m && typeof m.content === "string" && m.content.trim())
      .slice(-30)
      .map((m: any) => ({
        role: m.role === "assistant" ? "assistant" : "user",
        content: String(m.content).slice(0, 4000),
      }));
    if (messages.length === 0) {
      return new Response(JSON.stringify({ error: "A message is required" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY is not configured");

    const adminClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );
    // A workspace named in the request is only honoured for a signed-in member
    // of it. Everyone else is a website visitor and talks to the platform's own
    // workspace, so a visitor cannot drop records into someone else's account.
    let memberWorkspaceId: string | null = null;
    if (typeof workspaceId === "string" && workspaceId) {
      const caller = await getCaller(req, adminClient);
      if (caller && await isWorkspaceMember(adminClient, caller.id, workspaceId)) memberWorkspaceId = workspaceId;
    }
    const workspace = await resolveWorkspace(adminClient, memberWorkspaceId);

    // Load Sales Closer custom instructions for consistent brand voice
    let customInstructions = "";
    if (workspace) {
      const { data: closer } = await adminClient
        .from("sales_closer_settings")
        .select("system_prompt")
        .eq("workspace_id", workspace.id)
        .maybeSingle();
      if (closer?.system_prompt?.trim()) {
        customInstructions = closer.system_prompt.trim();
      }
    }

    // If frontend sends captured lead data, store it
    const leadEmail = typeof capturedLead?.email === "string" ? capturedLead.email.trim().toLowerCase() : "";
    if (leadEmail && leadEmail.length <= 255 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(leadEmail)) {
      try {
        const { data: already } = workspace
          ? await adminClient.from("leads").select("id").eq("workspace_id", workspace.id).ilike("email", leadEmail).limit(1)
          : { data: null };
        if (workspace && !(already && already.length > 0)) {
          await adminClient.from("leads").insert({
            workspace_id: workspace.id,
            user_id: workspace.owner_user_id,
            full_name: typeof capturedLead.name === "string" ? capturedLead.name.slice(0, 100) : null,
            email: leadEmail,
            source: "AI Chatbot",
            status: "New",
            notes: `Captured via Nexus AI chatbot conversation. Intent: ${String(capturedLead.intent || "General inquiry").slice(0, 200)}`,
          });
          console.log("Chatbot lead captured for workspace:", workspace.id);
        }
      } catch (err) {
        console.warn("Failed to capture chatbot lead:", err);
      }
    }

    // Human handoff: create a notification for the workspace owner + WhatsApp/SMS alert
    if (humanHandoff) {
      try {
        // One handoff alert per workspace every five minutes, so repeated
        // requests cannot flood the owner with notices and text messages.
        const { data: recentHandoff } = workspace
          ? await adminClient.from("notifications").select("id")
              .eq("workspace_id", workspace.id).eq("type", "human_handoff")
              .gte("created_at", new Date(Date.now() - 5 * 60 * 1000).toISOString()).limit(1)
          : { data: null };
        const handoffName = typeof humanHandoff.name === "string" ? humanHandoff.name.replace(/[<>]/g, "").slice(0, 100) : "";
        const handoffEmail = typeof humanHandoff.email === "string" ? humanHandoff.email.replace(/[<>\s]/g, "").slice(0, 255) : "";
        if (workspace && !(recentHandoff && recentHandoff.length > 0)) {
          await adminClient.from("notifications").insert({
            workspace_id: workspace.id,
            user_id: workspace.owner_user_id,
            title: "🙋 Human Agent Requested",
            body: handoffName
              ? `${handoffName} (${handoffEmail || "no email"}) wants to speak with a team member.`
              : "A visitor requested to speak with a human agent via the chatbot.",
            type: "human_handoff",
            meta: { name: handoffName || null, email: handoffEmail || null },
          });
          console.log("Human handoff notification created for workspace", workspace.id);

          // Send WhatsApp/SMS alert to workspace owner
          try {
            const { data: profile } = await adminClient
              .from("profiles")
              .select("phone, full_name")
              .eq("id", workspace.owner_user_id)
              .single();

            if (profile?.phone) {
              const visitorName = humanHandoff.name || "Unknown";
              const email = humanHandoff.email || "not provided";
              const alertMsg = `🚨🚨 URGENT: Human Agent Needed! 🚨🚨\n\nA website visitor wants to speak with your team RIGHT NOW.\n\n👤 Visitor: ${visitorName}\n📧 Email: ${email}\n\n⚡ Respond quickly — don't lose this lead!\n\n👉 Continue the conversation here:\nhttps://nexusflo24.lovable.app/dashboard/messages`;

              const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
              const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

              // Try WhatsApp first
              let sent = false;
              try {
                const waRes = await fetch(`${supabaseUrl}/functions/v1/whatsapp-send`, {
                  method: "POST",
                  headers: {
                    Authorization: `Bearer ${serviceRoleKey}`,
                    "Content-Type": "application/json",
                  },
                  body: JSON.stringify({
                    workspaceId: workspace.id,
                    to: profile.phone,
                    body: alertMsg,
                  }),
                });
                if (waRes.ok) {
                  sent = true;
                  console.log("Human handoff WhatsApp alert sent for workspace", workspace.id);
                } else {
                  console.warn("WhatsApp alert failed, will try SMS:", await waRes.text());
                }
              } catch (waErr) {
                console.warn("WhatsApp alert error, will try SMS:", waErr);
              }

              // Fallback to SMS
              if (!sent) {
                try {
                  const smsRes = await fetch(`${supabaseUrl}/functions/v1/sms-send`, {
                    method: "POST",
                    headers: {
                      Authorization: `Bearer ${serviceRoleKey}`,
                      "Content-Type": "application/json",
                    },
                    body: JSON.stringify({
                    workspaceId: workspace.id,
                      to: profile.phone,
                      message: alertMsg,
                      }),
                  });
                  if (smsRes.ok) {
                    console.log("Human handoff SMS alert sent for workspace", workspace.id);
                  } else {
                    console.warn("SMS alert also failed:", await smsRes.text());
                  }
                } catch (smsErr) {
                  console.warn("SMS alert error:", smsErr);
                }
              }
            } else {
              console.log("No phone number on owner profile, skipping WhatsApp/SMS alert for workspace", workspace.id);
            }
          } catch (alertErr) {
            console.warn("Failed to send WhatsApp/SMS handoff alert:", alertErr);
          }
        }
      } catch (err) {
        console.warn("Failed to create handoff notification:", err);
      }
    }

    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-3-flash-preview",
        messages: [
          { role: "system", content: customInstructions ? `${customInstructions}\n\n---\n\n${SYSTEM_PROMPT}` : SYSTEM_PROMPT },
          ...messages,
        ],
        stream: true,
      }),
    });

    if (!response.ok) {
      if (response.status === 429) {
        return new Response(JSON.stringify({ error: "Rate limit exceeded, please try again shortly." }), {
          status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (response.status === 402) {
        return new Response(JSON.stringify({ error: "AI credits exhausted. Please try again later." }), {
          status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const t = await response.text();
      console.error("AI gateway error:", response.status, t);
      return new Response(JSON.stringify({ error: "AI service unavailable" }), {
        status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(response.body, {
      headers: { ...corsHeaders, "Content-Type": "text/event-stream" },
    });
  } catch (e) {
    console.error("nexus-ai-chat error:", e);
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
