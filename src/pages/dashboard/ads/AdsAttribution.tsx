import { GitCompareArrows } from "lucide-react";
import { format } from "date-fns";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useWorkspaceId } from "@/hooks/useWorkspaceId";
import { useAdAttribution } from "@/hooks/useAds";
import { AdsEmptyState, KpiCard, ProviderBadge } from "@/components/ads/AdsPrimitives";
import { formatMoney, formatNumber } from "@/lib/ads/metrics";
import { Users, CalendarCheck, Coins } from "lucide-react";

export default function AdsAttribution() {
  const workspaceId = useWorkspaceId();
  const { data: rows = [], isLoading } = useAdAttribution(workspaceId);
  const booked = rows.filter((r) => r.has_appointment).length;
  const revenue = rows.reduce((s, r) => s + Number(r.revenue_attributed || 0), 0);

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
          <div className="grid gap-3 sm:grid-cols-3">
            <KpiCard label="Ad leads" value={formatNumber(rows.length)} icon={Users} />
            <KpiCard label="Booked" value={formatNumber(booked)} icon={CalendarCheck} />
            <KpiCard label="Attributed revenue" value={formatMoney(revenue)} icon={Coins} />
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
