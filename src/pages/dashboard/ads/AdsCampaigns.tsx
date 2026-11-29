import { useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Megaphone, ExternalLink } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useWorkspaceId } from "@/hooks/useWorkspaceId";
import { useAdCampaigns } from "@/hooks/useAds";
import { AdsEmptyState, ProviderBadge, StatusPill } from "@/components/ads/AdsPrimitives";
import { formatMoney } from "@/lib/ads/metrics";

export default function AdsCampaigns() {
  const workspaceId = useWorkspaceId();
  const { data: campaigns = [], isLoading } = useAdCampaigns(workspaceId);
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const status = params.get("status") ?? "all";
  const set = (k: string, v: string) => setParams((p) => { v && v !== "all" ? p.set(k, v) : p.delete(k); return p; }, { replace: true });

  const rows = useMemo(() => campaigns.filter((c) =>
    (status === "all" || c.status === status) && c.name.toLowerCase().includes(q.toLowerCase())), [campaigns, q, status]);

  return (
    <div className="space-y-4 pb-10">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Paid campaigns</h1>
        <p className="text-sm text-muted-foreground">Campaigns from your connected ad accounts. Ad spend is billed by Meta or LinkedIn directly.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Input className="max-w-xs" placeholder="Search campaigns" value={q} onChange={(e) => set("q", e.target.value)} />
        <Select value={status} onValueChange={(v) => set("status", v)}>
          <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent className="z-[70]">
            {["all", "active", "paused", "draft", "ended"].map((s) => <SelectItem key={s} value={s} className="capitalize">{s === "all" ? "All statuses" : s}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      {isLoading ? (
        <Skeleton className="h-48 w-full rounded-xl" />
      ) : campaigns.length === 0 ? (
        <AdsEmptyState
          icon={Megaphone}
          title="No campaigns yet"
          description="Connect an ad account to bring in your campaigns, or load sample data from the Overview to explore."
          action={<Button asChild><Link to="../accounts">Connect an ad account</Link></Button>}
        />
      ) : (
        <Card className="border-border/60">
          <CardContent className="overflow-x-auto p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Campaign</TableHead><TableHead>Channel</TableHead><TableHead>Status</TableHead>
                  <TableHead>Objective</TableHead><TableHead className="text-right">Budget</TableHead><TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.length === 0 ? (
                  <TableRow><TableCell colSpan={6} className="py-8 text-center text-sm text-muted-foreground">No campaigns match these filters.</TableCell></TableRow>
                ) : rows.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="font-medium">{c.name}{c.is_demo && <span className="ml-2 text-[10px] uppercase text-muted-foreground">sample</span>}</TableCell>
                    <TableCell><ProviderBadge provider={c.provider} /></TableCell>
                    <TableCell><StatusPill status={c.status} /></TableCell>
                    <TableCell className="text-sm text-muted-foreground">{c.objective ?? "—"}</TableCell>
                    <TableCell className="text-right text-sm">{formatMoney(Number(c.budget_amount), c.currency)} / {c.budget_type === "lifetime" ? "total" : "day"}</TableCell>
                    <TableCell>{c.external_url && <a href={c.external_url} target="_blank" rel="noreferrer" aria-label="Open in ad manager"><ExternalLink className="h-4 w-4 text-muted-foreground" /></a>}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
