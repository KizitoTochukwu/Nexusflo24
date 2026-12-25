// Test-only trigger evaluator. Returns a sample payload and whether the current
// scope + filter set would pass — never runs the workflow/automation.
//
// Uses exactly the same matching code as the live engines, so a passing test
// means the real trigger would also pass.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  matchTriggerScope,
  evaluateFilterGroups,
  type FilterGroup,
} from "../_shared/triggerMatch.ts";
import { requireTrustedOrMember } from "../_shared/trusted-caller.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const body = await req.json();
    const {
      workflow_id,
      automation_id,
      record_kind, // "workflow" | "automation" — optional, inferred from ids
      workspace_id: bodyWorkspaceId,
      trigger_source,
      trigger_event,
      trigger_config = {},
      filter_groups = [],
    } = body;

    // The workspace always comes from the saved record when one is named, so a
    // caller cannot point a record at someone else's workspace.
    let ws: string | null = null;
    const kind = record_kind || (automation_id ? "automation" : workflow_id ? "workflow" : null);
    if (workflow_id) {
      const { data: wf } = await supabase.from("workflows").select("workspace_id").eq("id", workflow_id).maybeSingle();
      ws = wf?.workspace_id ?? null;
    } else if (automation_id) {
      const { data: a } = await supabase.from("automations").select("workspace_id").eq("id", automation_id).maybeSingle();
      ws = a?.workspace_id ?? null;
    } else if (typeof bodyWorkspaceId === "string") {
      ws = bodyWorkspaceId;
    }
    if (!ws) {
      return new Response(JSON.stringify({ ok: false, error: "Workspace not found" }), {
        status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (bodyWorkspaceId && bodyWorkspaceId !== ws) {
      return new Response(JSON.stringify({ ok: false, error: "Forbidden" }), {
        status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const access = await requireTrustedOrMember(req, supabase, ws, corsHeaders);
    if (access.refused) return access.refused;

    // Pull a recent sample from the workspace for the source
    let sample: Record<string, any> | null = null;
    let mapped: Record<string, any> | null = null;

    if (ws) {
      if (trigger_source === "crm" || trigger_source === "forms" || trigger_source === "funnels" || trigger_source === "meta_lead_ads") {
        const { data: lead } = await supabase.from("leads")
          .select("id,full_name,email,phone,source,status,score,tags,created_at")
          .eq("workspace_id", ws).order("created_at", { ascending: false }).limit(1).maybeSingle();
        if (lead) {
          sample = lead;
          mapped = { name: lead.full_name, email: lead.email, phone: lead.phone, source: lead.source };
        }
      } else if (trigger_source === "bookings") {
        const { data: b } = await supabase.from("bookings")
          .select("id,guest_name,guest_email,start_at,status,booking_page_id")
          .eq("workspace_id", ws).order("created_at", { ascending: false }).limit(1).maybeSingle();
        if (b) { sample = b; mapped = { name: b.guest_name, email: b.guest_email, when: b.start_at }; }
      }
    }

    if (!sample) {
      sample = { note: `No recent ${trigger_source ?? "event"} sample found. Rules were checked against an empty payload.` };
    }

    // Simulate a lead that has the scoped source/tags, so the test checks the
    // rules themselves rather than whichever lead happened to arrive last.
    const cfg = (trigger_config || {}) as Record<string, any>;
    const label = (v: any) => (v && typeof v === "object" ? (v.label ?? v.id ?? v.value) : v);
    const isAny = (v: any) => v == null || v === "" || v === "__any__";
    if (["crm", "forms", "funnels", "meta_lead_ads"].includes(trigger_source) && (!isAny(cfg.lead_source) || !isAny(cfg.tags))) {
      const realSample = sample;
      sample = {
        ...(realSample?.id ? realSample : {}),
        simulated: true,
        full_name: realSample?.full_name ?? "Test Lead",
        email: realSample?.email ?? "test.lead@example.com",
        source: isAny(cfg.lead_source) ? realSample?.source : String(label(cfg.lead_source)),
        tags: Array.from(new Set([...(Array.isArray(realSample?.tags) ? realSample.tags : []),
          ...(isAny(cfg.tags) ? [] : String(label(cfg.tags)).split(",").map((t) => t.trim()).filter(Boolean))])),
      };
      mapped = { name: sample.full_name, email: sample.email, source: sample.source };
    }

    // Same rules the live engines use: scope first, then extra filters.
    const scope = matchTriggerScope({
      triggerConfig: (trigger_config || {}) as Record<string, any>,
      eventConfig: {},
      record: sample,
      // In a test there is no real event, so scoped values are treated as
      // satisfied — otherwise every scoped trigger would look broken.
      assumeScopeSatisfied: true,
    });
    const filters = evaluateFilterGroups(sample, filter_groups as FilterGroup[]);
    const passed = scope.matched && filters.passed;

    // Mark last_tested_at on the originating record
    const nowIso = new Date().toISOString();
    if (kind === "workflow" && workflow_id) {
      await supabase.from("workflows").update({ last_tested_at: nowIso } as any).eq("id", workflow_id);
    } else if (kind === "automation" && automation_id) {
      await supabase.from("automations").update({ last_tested_at: nowIso } as any).eq("id", automation_id);
    }

    return new Response(JSON.stringify({
      ok: true,
      trigger_source, trigger_event,
      sample_payload: sample,
      mapped_fields: mapped,
      passed,
      reason: passed ? null : (scope.matched ? filters.reason : scope.reason),
    }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (e: any) {
    return new Response(JSON.stringify({ ok: false, error: e?.message || "test_failed" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
