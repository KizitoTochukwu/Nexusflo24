import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { startOfDay } from "date-fns";
import { bucketLeadsByDay, leadsChartStart, percentOf } from "@/lib/dashboard/overviewMetrics";
import { useDemoMode } from "@/hooks/useDemoMode";
import { generateDemoMetrics } from "@/lib/demo/demoData";

export function useDashboardMetrics(workspaceId: string) {
  const { user } = useAuth();
  const { data: demoSettings } = useDemoMode(workspaceId);
  const queryClient = useQueryClient();

  // Real-time subscription: auto-refresh metrics on campaign_messages or leads changes
  useEffect(() => {
    if (!workspaceId || demoSettings?.demo_mode_enabled) return;

    const channel = supabase
      .channel(`dashboard-rt-${workspaceId}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "campaign_messages", filter: `workspace_id=eq.${workspaceId}` },
        () => { queryClient.invalidateQueries({ queryKey: ["dashboard-metrics", workspaceId] }); }
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "leads", filter: `workspace_id=eq.${workspaceId}` },
        () => { queryClient.invalidateQueries({ queryKey: ["dashboard-metrics", workspaceId] }); }
      )
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [workspaceId, demoSettings?.demo_mode_enabled, queryClient]);

  return useQuery({
    queryKey: ["dashboard-metrics", workspaceId, demoSettings?.demo_mode_enabled, demoSettings?.demo_seed_variant],
    queryFn: async () => {
      // If demo mode is on, return deterministic demo data
      if (demoSettings?.demo_mode_enabled) {
        return generateDemoMetrics(workspaceId, demoSettings.demo_seed_variant);
      }

      const now = new Date();
      const todayStart = startOfDay(now).getTime();
      const weekStart = leadsChartStart(now).toISOString();

      // Counts are worked out in the database and every request runs at once, so the
      // overview stays exact and quick however many leads a workspace holds.
      const countLeads = () =>
        supabase.from("leads").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId);
      const countVerdict = (verdict: string) => countLeads().eq("ai_qualification->>verdict", verdict);
      const countDelivered = () =>
        supabase
          .from("campaign_messages")
          .select("id", { count: "exact", head: true })
          .eq("workspace_id", workspaceId)
          .in("delivery_status", ["delivered", "sent"]);

      // Creation times for the 7-day chart, read in pages so a busy week is never cut short.
      const loadWeekLeads = async () => {
        const PAGE = 1000;
        const times: string[] = [];
        for (let from = 0; ; from += PAGE) {
          const { data } = await supabase
            .from("leads")
            .select("id, created_at")
            .eq("workspace_id", workspaceId)
            .gte("created_at", weekStart)
            .order("created_at", { ascending: true })
            .order("id", { ascending: true })
            .range(from, from + PAGE - 1);
          const rows = data ?? [];
          times.push(...rows.map((r) => r.created_at));
          if (rows.length < PAGE) break;
        }
        return times;
      };

      const [
        totalRes, weekLeads, recentRes,
        qualifiedRes, hotRes, warmRes, coldRes, notQualifiedRes,
        deliveredRes, openedRes, clickedRes,
        campaignsRes, paymentsRes, subRes,
      ] = await Promise.all([
        countLeads(),
        loadWeekLeads(),
        supabase
          .from("leads")
          .select("id, status, created_at, score, full_name, email, source, ai_qualification")
          .eq("workspace_id", workspaceId)
          .order("created_at", { ascending: false })
          .limit(5),
        countLeads().not("ai_qualification->>verdict", "is", null),
        countVerdict("hot"),
        countVerdict("warm"),
        countVerdict("cold"),
        countVerdict("not_qualified"),
        countDelivered(),
        countDelivered().eq("opened", true),
        countDelivered().eq("clicked", true),
        supabase
          .from("campaigns")
          .select("id, name, sent_count, open_rate, click_rate, status")
          .eq("workspace_id", workspaceId)
          .order("created_at", { ascending: false })
          .limit(6),
        // Revenue from payment_events
        supabase
          .from("payment_events")
          .select("type, payload, created_at")
          .eq("type", "invoice.payment_succeeded")
          .order("created_at", { ascending: false })
          .limit(100),
        // MRR from current subscription
        supabase.from("subscriptions").select("plan, status").eq("user_id", user!.id).maybeSingle(),
      ]);

      const totalLeads = totalRes.count ?? 0;
      const newLeadsToday = weekLeads.filter((t) => new Date(t).getTime() >= todayStart).length;
      const leadsChartData = bucketLeadsByDay(weekLeads, now);
      const recentLeads = recentRes.data ?? [];

      const deliveredCount = deliveredRes.count ?? 0;
      const hasEmailData = deliveredCount > 0;
      const openRate = percentOf(openedRes.count ?? 0, deliveredCount);
      const clickRate = percentOf(clickedRes.count ?? 0, deliveredCount);

      const campaignChartData = (campaignsRes.data ?? [])
        .filter(c => c.sent_count > 0)
        .map(c => ({
          name: c.name.length > 15 ? c.name.substring(0, 15) + "…" : c.name,
          sent: c.sent_count,
          opened: Math.round(c.sent_count * (c.open_rate / 100)),
          clicked: Math.round(c.sent_count * (c.click_rate / 100)),
        }));

      // AI qualification distribution
      const aiDistribution = {
        hot: hotRes.count ?? 0,
        warm: warmRes.count ?? 0,
        cold: coldRes.count ?? 0,
        not_qualified: notQualifiedRes.count ?? 0,
        total: qualifiedRes.count ?? 0,
      };

      const successfulPayments = paymentsRes.data ?? [];
      const totalRevenue = successfulPayments.reduce((sum, e) => {
        const p = e.payload as any;
        const amount = p?.amount_paid || p?.total || 0;
        return sum + amount / 100;
      }, 0);

      const sub = subRes.data;
      const mrr = sub?.status === "active"
        ? (sub.plan === "pro" ? 49 : sub.plan === "agency" ? 149 : sub.plan === "starter" ? 19 : sub.plan === "plus" ? 39 : sub.plan === "enterprise" ? 249 : 0)
        : 0;

      const revenue = totalRevenue > 0 ? totalRevenue : mrr > 0 ? mrr : null;

      return {
        totalLeads,
        newLeadsToday,
        openRate,
        clickRate,
        hasEmailData,
        leadsChartData,
        recentLeads,
        campaignChartData,
        hasCampaignData: campaignChartData.length > 0,
        revenue,
        isDemo: false,
        aiDistribution,
      };
    },
    enabled: !!user && !!workspaceId && demoSettings !== undefined,
  });
}
