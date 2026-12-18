import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import type { CampaignDraft } from "@/lib/ads/campaignRules";
import type { AdCampaign } from "@/hooks/useAds";

export type MetaPageAsset = { id: string; name: string; instagram: { id: string; username: string | null } | null };

/** Calls ads-campaigns and surfaces the server's own message instead of a generic error. */
async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("ads-campaigns", { body });
  if (error) {
    let payload: any = null;
    try { payload = await (error as any).context?.json(); } catch { /* not JSON */ }
    const err = new Error(payload?.error ? (typeof payload.error === "string" ? payload.error : "Some fields are invalid.") : error.message) as Error & { needsConfirmation?: boolean | undefined; needsReconnect?: boolean | undefined };
    err.needsConfirmation = !!payload?.needs_confirmation;
    err.needsReconnect = !!payload?.needs_reconnect;
    throw err;
  }
  return data as T;
}

export function useMetaAdAssets(workspaceId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["meta-ad-assets", workspaceId],
    queryFn: () => call<{ can_manage_ads: boolean; pages: MetaPageAsset[] }>({ action: "assets", workspace_id: workspaceId }),
    enabled: enabled && !!workspaceId,
    retry: false,
    staleTime: 10 * 60 * 1000,
  });
}

const invalidate = (qc: ReturnType<typeof useQueryClient>) => {
  qc.invalidateQueries({ queryKey: ["ad-campaigns"] });
  qc.invalidateQueries({ queryKey: ["ad-campaign"] });
};

export function useSaveCampaignDraft() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: { workspaceId: string; clientRequestId: string; campaignId?: string | undefined; draft: CampaignDraft & { page_id: string | null; instagram_actor_id: string | null } }) =>
      call<{ campaign: AdCampaign }>({ action: "save_draft", workspace_id: p.workspaceId, client_request_id: p.clientRequestId, campaign_id: p.campaignId, draft: p.draft }),
    onSuccess: () => invalidate(qc),
  });
}

export function useLaunchCampaign() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (campaignId: string) => call<{ campaign: AdCampaign }>({ action: "launch", campaign_id: campaignId, confirm_spend: true }),
    onSuccess: () => { invalidate(qc); toast.success("Campaign launched. Meta is reviewing the ad."); },
    onSettled: () => invalidate(qc),
  });
}

export function useSetCampaignStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: { campaignId: string; status: "paused" | "active"; confirmSpend?: boolean | undefined }) =>
      call<{ campaign: AdCampaign }>({ action: "set_status", campaign_id: p.campaignId, status: p.status, confirm_spend: p.confirmSpend }),
    onSuccess: (_d, p) => { invalidate(qc); toast.success(p.status === "paused" ? "Campaign paused" : "Campaign resumed"); },
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useUpdateCampaignBudget() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: { campaignId: string; amount: number; confirmIncrease?: boolean | undefined }) =>
      call<{ campaign: AdCampaign }>({ action: "update_budget", campaign_id: p.campaignId, budget_amount: p.amount, confirm_increase: p.confirmIncrease }),
    onSuccess: () => { invalidate(qc); toast.success("Budget updated"); },
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useDeleteCampaignDraft() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (campaignId: string) => call({ action: "delete_draft", campaign_id: campaignId }),
    onSuccess: () => { invalidate(qc); toast.success("Draft deleted"); },
    onError: (e: Error) => toast.error(e.message),
  });
}
