import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

import { verifyTrackingSig } from "../_shared/tracking-sig.ts";

// New emails carry signed unsubscribe links. The unsubscribe page only passes
// the signature on once the app has been published, so unsigned requests are
// still honoured for leads emailed before the first date, until the second.
const SIGNED_LINKS_SINCE = "2027-01-31T00:00:00Z";
const LEGACY_LINKS_ACCEPTED_UNTIL = "2027-03-31T00:00:00Z";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    let leadId: string | null = null;
    let workspaceId: string | null = null;
    let sig: string | null = null;

    if (req.method === "POST") {
      const body = await req.json();
      leadId = body.lid;
      workspaceId = body.wid;
      sig = typeof body.sig === "string" ? body.sig : null;
    } else {
      const url = new URL(req.url);
      leadId = url.searchParams.get("lid");
      workspaceId = url.searchParams.get("wid");
      sig = url.searchParams.get("sig");
    }

    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!leadId || !workspaceId || !uuid.test(String(leadId)) || !uuid.test(String(workspaceId))) {
      return new Response(JSON.stringify({ status: "invalid", message: "Missing parameters" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    // Only links this platform put in an email may unsubscribe someone. Links
    // in emails sent before signing was added carry no signature; those are
    // honoured for a limited period, and only for a lead that really was
    // emailed before the change.
    let allowed = await verifyTrackingSig(sig, String(leadId), String(workspaceId), "unsubscribe");
    if (!allowed && !sig && Date.now() < Date.parse(LEGACY_LINKS_ACCEPTED_UNTIL)) {
      const { data: earlier } = await supabase
        .from("email_logs")
        .select("id")
        .eq("lead_id", leadId)
        .eq("workspace_id", workspaceId)
        .eq("direction", "outbound")
        .lt("created_at", SIGNED_LINKS_SINCE)
        .limit(1);
      allowed = Array.isArray(earlier) && earlier.length > 0;
    }
    if (!allowed) {
      return new Response(JSON.stringify({ status: "invalid", message: "This unsubscribe link is invalid or expired." }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: lead, error } = await supabase
      .from("leads")
      .select("id, tags, full_name, email")
      .eq("id", leadId)
      .eq("workspace_id", workspaceId)
      .single();

    if (error || !lead) {
      return new Response(JSON.stringify({ status: "not_found", message: "Lead not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const existingTags: string[] = lead.tags || [];
    if (existingTags.includes("unsubscribed")) {
      return new Response(JSON.stringify({ status: "already_unsubscribed" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    await supabase
      .from("leads")
      .update({ tags: [...existingTags, "unsubscribed"] })
      .eq("id", leadId)
      .eq("workspace_id", workspaceId);

    await supabase.from("lead_activities").insert({
      lead_id: leadId,
      workspace_id: workspaceId,
      user_id: "00000000-0000-0000-0000-000000000000",
      type: "email_unsubscribe",
      meta: { source: "email_footer" },
    });

    return new Response(JSON.stringify({ status: "success" }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err: any) {
    console.error("unsubscribe error:", err);
    return new Response(JSON.stringify({ status: "error", message: "Internal error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
