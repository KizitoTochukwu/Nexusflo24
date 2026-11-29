import { GitCompareArrows } from "lucide-react";
import { format } from "date-fns";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useWorkspaceId } from "@/hooks/useWorkspaceId";
import { useAdAttribution } from "@/hooks/useAds";
import { AdsEmptyState, KpiCard, ProviderBadge } from "@/components/ads/AdsPrimitives";
import { formatMoney, formatNumber } from "@/lib/ads/metrics";
import { Users, CalendarCheck } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAdCampaigns } from "@/hooks/useAds";
import { costPerEnquiry } from "@/lib/ads/campaignRules";

export default function AdsAttribution() {
  const workspaceId = useWorkspaceId();
  const { data: rows = [], isLoading } = useAdAttribution(workspaceId);
  const booked = rows.filter((r) => r.has_appointment).length;
  const { data: campaigns = [] } = useAdCampaigns(workspaceId);
  const since = new Date(Date.now() - 29 * 86_400_000).toISOString().slice(0, 10);
  const { data: metrics = [] } = useQuery({
    queryKey: ["ad-metrics-30d", workspaceId, since],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("ad_metrics_daily")
        .select("campaign_id, spend, impressions, clicks").eq("workspace_id", workspaceId).gte("date", since).limit(5000);
      if (error) throw error;
      return data as { campaign_id: string; spend: number; impressions: number; clicks: number }[];
    },
    enabled: !!workspaceId,
  });
  // Results per campaign for the same 30-day window, one currency per campaign.
  const byCampaign = campaigns.filter((c) => !c.external_campaign_id.startsWith("draft-")).map((c) => {
    const m = metrics.filter((x) => x.campaign_id === c.id);
    const spend = m.reduce((s, x) => s + Number(x.spend), 0);
    const leads = rows.filter((r) => r.campaign_id === c.id && r.first_touch_at && r.first_touch_at.slice(0, 10) >= since);
    return {
      c, spend, impressions: m.reduce((s, x) => s + Number(x.impressions), 0), clicks: m.reduce((s, x) => s + Number(x.clicks), 0),
      enquiries: leads.length, bookings: leads.filter((l) => l.has_appointment).length,
      tracked: !!c.utm_campaign, cpe: c.utm_campaign ? costPerEnquiry(spend, leads.length, [c.currency]) : null,
    };
  }).filter((r) => r.spend > 0 || r.enquiries > 0);

  return (
    <div className="space-y-4 pb-10">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Lead attribution</h1>
        <p className="text-sm text-muted-foreground">See which campaign and ad brought in each lead, and whether they booked or bought.</p>
      </div>
      {isLoading ? (
        <Skeleton className="h-48 w-full rounded-xl" />
      ) : rows.length === 0 ? (
        <AdsEmptyState
          icon={GitCompareArrows}
          title="No attributed leads yet"
          description="When leads arrive from your ads or tagged links, you'll see their campaign, ad and outcome here."
        />
      ) : (
        <>
          {byCampaign.length > 0 && (
            <Card className="border-border/60">
              <CardContent className="overflow-x-auto p-0">
                <div className="px-4 pt-4 text-sm font-medium">Campaign results · last 30 days</div>
                <p className="px-4 text-xs text-muted-foreground">Spend, impressions and link clicks are reported by Meta. Enquiries and bookings come from your CRM. Each campaign is shown in its own currency.</p>
                <Table>
                  <TableHeader><TableRow>
                    <TableHead>Campaign</TableHead><TableHead className="text-right">Spend</TableHead><TableHead className="text-right">Impressions</TableHead>
                    <TableHead className="text-right">Link clicks</TableHead><TableHead className="text-right">Enquiries</TableHead><TableHead className="text-right">Bookings</TableHead><TableHead className="text-right">Cost per enquiry</TableHead>
                  </TableRow></TableHeader>
                  <TableBody>{byCampaign.map((r) => (
                    <TableRow key={r.c.id}>
                      <TableCell className="font-medium">{r.c.name}</TableCell>
                      <TableCell className="text-right">{formatMoney(r.spend, r.c.currency)}</TableCell>
                      <TableCell className="text-right">{formatNumber(r.impressions)}</TableCell>
                      <TableCell className="text-right">{formatNumber(r.clicks)}</TableCell>
                      <TableCell className="text-right">{r.tracked ? formatNumber(r.enquiries) : "Tracking unavailable"}</TableCell>
                      <TableCell className="text-right">{r.tracked ? formatNumber(r.bookings) : "—"}</TableCell>
                      <TableCell className="text-right">{r.cpe != null ? formatMoney(r.cpe, r.c.currency) : r.tracked ? "—" : "Tracking unavailable"}</TableCell>
                    </TableRow>))}</TableBody>
                </Table>
              </CardContent>
            </Card>
          )}
          <div className="grid gap-3 sm:grid-cols-3">
            <KpiCard label="Ad leads" value={formatNumber(rows.length)} icon={Users} />
            <KpiCard label="Booked" value={formatNumber(booked)} icon={CalendarCheck} />
            <KpiCard label="Campaigns with results (30 days)" value={formatNumber(byCampaign.length)} icon={GitCompareArrows} />
          </div>
          <Card className="border-border/60">
            <CardContent className="overflow-x-auto p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Lead</TableHead><TableHead>Channel</TableHead><TableHead>Campaign</TableHead>
                    <TableHead>Ad</TableHead><TableHead>Outcome</TableHead><TableHead>First seen</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell><div className="font-medium">{r.lead_name ?? "Unknown"}</div><div className="text-xs text-muted-foreground">{r.lead_email}</div></TableCell>
                      <TableCell><ProviderBadge provider={r.provider} /></TableCell>
                      <TableCell className="text-sm">{r.campaign_name ?? r.utm_campaign ?? "—"}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{r.creative_name ?? "—"}</TableCell>
                      <TableCell className="text-sm">{r.deal_status === "won" ? "Customer" : r.has_appointment ? "Booked" : r.is_qualified ? "Qualified" : "New"}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{r.first_touch_at ? format(new Date(r.first_touch_at), "d MMM yyyy") : "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
