import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { usePlanGating } from "@/hooks/usePlanGating";
import { fireAutomationsForLeads } from "@/lib/automations/fireTriggers";
import { parseLeadDbError } from "@/lib/leads/duplicateError";
import { normalizePhoneE164 } from "@/lib/leads/phone";

export const PIPELINE_STAGES = [
  { value: "new_lead", label: "New Lead", color: "bg-blue-100 text-blue-700" },
  { value: "contacted", label: "Contacted", color: "bg-indigo-100 text-indigo-700" },
  { value: "engaged", label: "Engaged", color: "bg-purple-100 text-purple-700" },
  { value: "qualified", label: "Qualified", color: "bg-amber-100 text-amber-700" },
  { value: "demo_booked", label: "Demo Booked", color: "bg-yellow-100 text-yellow-800" },
  { value: "proposal_sent", label: "Proposal Sent", color: "bg-orange-100 text-orange-700" },
  { value: "won", label: "Won", color: "bg-green-100 text-green-700" },
  { value: "customer", label: "Customer", color: "bg-emerald-100 text-emerald-800" },
  { value: "lost", label: "Lost", color: "bg-muted text-muted-foreground" },
] as const;

export type PipelineStage = typeof PIPELINE_STAGES[number]["value"];

export type Lead = {
  id: string;
  user_id: string;
  workspace_id: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  source: string | null;
  score: number;
  status: string;
  tags: string[];
  notes: string | null;
  last_activity_at: string | null;
  created_at: string;
  updated_at: string;
  pipeline_stage: PipelineStage;
  assigned_owner_id: string | null;
  campaign_name: string | null;
  funnel_name: string | null;
  ai_qualification: Record<string, unknown> | null;
};

export type LeadActivity = {
  id: string;
  lead_id: string;
  user_id: string;
  workspace_id: string;
  type: string;
  meta: Record<string, unknown>;
  created_at: string;
};

export type LeadFilters = {
  search?: string | undefined;
  status?: string | undefined;
  source?: string | undefined;
  pipeline_stage?: PipelineStage | undefined;
  sort?: "newest" | "oldest" | "highest_score" | undefined;
};

// Historic records were saved with inconsistent wording/casing.
const STATUS_ALIASES: Record<string, string[]> = {
  new: ["New", "new lead", "lead"],
  warm: ["Warm"],
  hot: ["Hot"],
  won: ["Won", "customer"],
  lost: ["Lost", "unqualified"],
};



export function useLeads(workspaceId: string, filters: LeadFilters = {}) {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["leads", workspaceId, filters],
    queryFn: async () => {
      let query = supabase.from("leads").select("*").eq("workspace_id", workspaceId);

      if (filters.search) {
        query = query.or(
          `full_name.ilike.%${filters.search}%,email.ilike.%${filters.search}%`
        );
      }
      if (filters.status && filters.status !== "All") {
        // Match status regardless of capitalisation, and treat known aliases
        // (e.g. "new lead") as the same status.
        const aliases = STATUS_ALIASES[filters.status.trim().toLowerCase()] ?? [filters.status];
        query = query.or(aliases.map((a) => `status.ilike.${a}`).join(","));
      }
      if (filters.source && filters.source !== "All") {
        query = query.eq("source", filters.source);
      }
      if (filters.pipeline_stage) {
        query = query.eq("pipeline_stage", filters.pipeline_stage);
      }

      if (filters.sort === "oldest") {
        query = query.order("created_at", { ascending: true });
      } else if (filters.sort === "highest_score") {
        query = query.order("score", { ascending: false });
      } else {
        query = query.order("created_at", { ascending: false });
      }

      const { data, error } = await query;
      if (error) throw error;
      return (data ?? []) as Lead[];
    },
    enabled: !!user && !!workspaceId,
  });
}

export function useLeadStats(workspaceId: string) {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["lead-stats", workspaceId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("leads")
        .select("status, created_at, score")
        .eq("workspace_id", workspaceId);
      if (error) throw error;
      const leads = data ?? [];
      const total = leads.length;
      const matches = (l: any, key: string) => {
        const value = String(l.status ?? "").trim().toLowerCase();
        return (STATUS_ALIASES[key] ?? [key]).some((a) => a.toLowerCase() === value);
      };
      const newCount = leads.filter((l: any) => matches(l, "new")).length;
      const warm = leads.filter((l: any) => matches(l, "warm")).length;
      const hot = leads.filter((l: any) => matches(l, "hot")).length;
      const won = leads.filter((l: any) => matches(l, "won")).length;
      return { total, newCount, warm, hot, won, leads };
    },
    enabled: !!user && !!workspaceId,
  });
}

export function useLeadActivities(leadId: string | null) {
  return useQuery({
    queryKey: ["lead-activities", leadId],
    queryFn: async () => {
      if (!leadId) return [];
      const { data, error } = await supabase
        .from("lead_activities")
        .select("*")
        .eq("lead_id", leadId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as LeadActivity[];
    },
    enabled: !!leadId,
  });
}

export function useCreateLead() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const { checkLimit } = usePlanGating();

  return useMutation({
    mutationFn: async (lead: Partial<Lead> & { workspace_id: string }) => {
      // Check lead count limit
      const { count } = await supabase
        .from("leads")
        .select("id", { count: "exact", head: true })
        .eq("workspace_id", lead.workspace_id);
      const { allowed, limit } = checkLimit("maxLeads", count || 0);
      if (!allowed) {
        throw new Error(`Lead limit reached (${limit}). Upgrade your plan for more.`);
      }

      // Normalize phone before insert so dedup constraints work consistently
      const normalizedPhone = lead.phone ? normalizePhoneE164(lead.phone) : null;
      if (lead.phone && !normalizedPhone) {
        throw new Error("Invalid phone format. Use international format like +447517327597.");
      }

      const { data, error } = await supabase
        .from("leads")
        .insert({ ...lead, phone: normalizedPhone, user_id: user!.id } as any)
        .select()
        .single();
      if (error) {
        const parsed = parseLeadDbError(error);
        throw Object.assign(new Error(parsed.message), { kind: parsed.kind, field: parsed.field });
      }

      await supabase.from("lead_activities").insert({
        lead_id: data.id,
        user_id: user!.id,
        workspace_id: lead.workspace_id,
        type: "stage_change",
        meta: { new_status: lead.status || "New", note: "Lead created" },
      } as any);

      // Fire new_lead automations for manually-created leads
      fireAutomationsForLeads({
        workspaceId: lead.workspace_id,
        leadIds: [data.id],
        triggerType: "new_lead",
      }).catch((e) => console.error("[useCreateLead] fireAutomationsForLeads:", e));

      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["leads"] });
      qc.invalidateQueries({ queryKey: ["lead-stats"] });
      toast.success("Lead created");
    },
    onError: (e: any) => toast.error(e.message || "Failed to create lead"),
  });
}

export function useUpdateLead() {
  const qc = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: async ({ id, prev, workspace_id, ...updates }: Partial<Lead> & { id: string; prev?: Partial<Lead> | undefined; workspace_id?: string | undefined }) => {
      // Normalize phone if it's being updated
      if (updates.phone !== undefined && updates.phone !== null && updates.phone !== "") {
        const normalized = normalizePhoneE164(updates.phone);
        if (!normalized) {
          throw new Error("Invalid phone format. Use international format like +447517327597.");
        }
        updates.phone = normalized;
      }

      const { data, error } = await supabase
        .from("leads")
        .update(updates as any)
        .eq("id", id)
        .select()
        .single();
      if (error) {
        const parsed = parseLeadDbError(error);
        throw Object.assign(new Error(parsed.message), { kind: parsed.kind, field: parsed.field });
      }

      if (prev?.status && updates.status && prev.status !== updates.status && workspace_id) {
        await supabase.from("lead_activities").insert({
          lead_id: id,
          user_id: user!.id,
          workspace_id,
          type: "stage_change",
          meta: { old_status: prev.status, new_status: updates.status },
        } as any);
      }

      // Fire tag campaign + automation triggers if tags changed
      if (workspace_id && updates.tags && prev?.tags) {
        const oldTags = prev.tags || [];
        const newTags = updates.tags || [];
        const added = newTags.filter((t) => !oldTags.includes(t));
        const removed = oldTags.filter((t) => !newTags.includes(t));

        for (const tag of added) {
          // Existing campaign-trigger flow
          supabase.functions.invoke("check-campaign-triggers", {
            body: { workspace_id, lead_id: id, trigger_type: "tag_added", trigger_value: tag },
          }).catch((e) => console.error("tag_added trigger error:", e));

          // Fire matching automations: lead_tagged (specific tag) + tag_added (any tag)
          fireAutomationsForLeads({
            workspaceId: workspace_id,
            leadIds: [id],
            triggerType: "lead_tagged",
            triggerConfigMatch: { tag },
          });
          fireAutomationsForLeads({
            workspaceId: workspace_id,
            leadIds: [id],
            triggerType: "tag_added",
          });
        }
        for (const tag of removed) {
          supabase.functions.invoke("check-campaign-triggers", {
            body: { workspace_id, lead_id: id, trigger_type: "tag_removed", trigger_value: tag },
          }).catch((e) => console.error("tag_removed trigger error:", e));
        }
      }

      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["leads"] });
      qc.invalidateQueries({ queryKey: ["lead-stats"] });
      toast.success("Lead updated");
    },
    onError: (e: any) => toast.error(e.message || "Failed to update lead"),
  });
}

export function useDeleteLead() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("leads").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["leads"] });
      qc.invalidateQueries({ queryKey: ["lead-stats"] });
      toast.success("Lead deleted");
    },
    onError: (e: any) => toast.error(e.message || "Failed to delete lead"),
  });
}

export function useLogActivity() {
  const qc = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: async ({ leadId, type, meta, workspaceId }: { leadId: string; type: string; meta?: Record<string, unknown> | undefined; workspaceId: string }) => {
      const { error } = await supabase.from("lead_activities").insert({
        lead_id: leadId,
        user_id: user!.id,
        workspace_id: workspaceId,
        type,
        meta: meta || {},
      } as any);
      if (error) throw error;
    },
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["lead-activities", vars.leadId] });
      qc.invalidateQueries({ queryKey: ["leads"] });
    },
  });
}
