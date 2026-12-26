import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  // Require authenticated caller — prevents anonymous AI credit abuse
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  const authedClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  const token = authHeader.replace("Bearer ", "").trim();
  const { data: claimsData, error: claimsErr } = await authedClient.auth.getClaims(token);
  if (claimsErr || !claimsData?.claims?.sub) {
    console.error("[generate-campaign-copy] auth failed:", claimsErr?.message ?? "no sub in token");
    return new Response(
      JSON.stringify({ error: "Unauthorized", details: claimsErr?.message ?? "Invalid or expired session" }),
      { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }

  try {
    const input = await req.json();
    // Only known channel and tone names reach the model's instructions; the
    // free-text objective is reduced to plain words and capped.
    const pick = (v: unknown, allowed: string[], fallback: string) =>
      allowed.includes(String(v ?? "").toLowerCase().trim()) ? String(v).toLowerCase().trim() : fallback;
    const channel = pick(input.channel, ["email", "sms", "whatsapp"], "email");
    const plainWords = (v: unknown, max: number) =>
      String(v ?? "").replace(/[^\p{L}\p{N} _&,.'-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, max);
    const tone = plainWords(input.tone, 40) || "professional";
    const objective = String(input.objective ?? "").replace(/[^\p{L}\p{N} _&,.'-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "promotion";
    const context = typeof input.context === "string" ? input.context.slice(0, 4000) : input.context;
    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY is not configured");

    const systemPrompt = `You are an expert marketing copywriter. Generate campaign copy for a ${channel} campaign.

Rules:
- Tone: ${tone || "professional"}
- Objective: ${objective || "promotion"}
- Channel: ${channel || "email"}
- For email: generate subject line and an HTML-formatted body using these supported tags:
  • <b>bold</b>, <i>italic</i>, <u>underline</u> for emphasis
  • Use bullet points with "• " prefix on new lines
  • Use numbered lists with "1. " prefix on new lines
  • Use "---" on its own line for horizontal dividers
  • Use <a href="URL">link text</a> for links
  • Include a clear CTA, ideally as: [button text](URL) format
  • Use \\n for line breaks between paragraphs
  • Include {{first_name}} variable for personalization
  • Do NOT use <p>, <div>, <h1>, or other block-level HTML tags — only inline formatting
- For WhatsApp: keep it concise, conversational, use emojis sparingly, use {{first_name}} for personalization
- For SMS: max 160 characters, punchy and action-oriented
- Generate 2 variants so the user can choose

Respond with valid JSON using this exact structure:
{
  "variants": [
    { "subject": "...", "body": "...", "cta": "..." },
    { "subject": "...", "body": "...", "cta": "..." }
  ]
}`;

    const userPrompt = context
      ? `Generate campaign copy for: ${context}`
      : `Generate a ${tone || "professional"} ${objective || "promotional"} ${channel || "email"} campaign message.`;

    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-3-flash-preview",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        tools: [
          {
            type: "function",
            function: {
              name: "generate_copy",
              description: "Return campaign copy variants",
              parameters: {
                type: "object",
                properties: {
                  variants: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        subject: { type: "string", description: "Subject line or headline" },
                        body: { type: "string", description: "Message body" },
                        cta: { type: "string", description: "Call to action text" },
                      },
                      required: ["subject", "body", "cta"],
                      additionalProperties: false,
                    },
                  },
                },
                required: ["variants"],
                additionalProperties: false,
              },
            },
          },
        ],
        tool_choice: { type: "function", function: { name: "generate_copy" } },
      }),
    });

    if (!response.ok) {
      if (response.status === 429) {
        return new Response(JSON.stringify({ error: "Rate limit exceeded. Please try again shortly." }), {
          status: 429,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (response.status === 402) {
        return new Response(JSON.stringify({ error: "AI credits exhausted. Please add credits in Settings." }), {
          status: 402,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const t = await response.text();
      console.error("AI gateway error:", response.status, t);
      throw new Error("AI gateway error");
    }

    const data = await response.json();
    const toolCall = data.choices?.[0]?.message?.tool_calls?.[0];
    let variants;

    if (toolCall?.function?.arguments) {
      variants = JSON.parse(toolCall.function.arguments);
    } else {
      // Fallback: try to parse from content
      const content = data.choices?.[0]?.message?.content || "";
      const jsonMatch = content.match(/\{[\s\S]*\}/);
      variants = jsonMatch ? JSON.parse(jsonMatch[0]) : { variants: [] };
    }

    return new Response(JSON.stringify(variants), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("generate-campaign-copy error:", e);
    return new Response(JSON.stringify({ error: "Failed to generate campaign copy. Please try again." }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
