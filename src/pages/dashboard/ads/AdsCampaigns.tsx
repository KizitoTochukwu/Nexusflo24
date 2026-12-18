import { useMemo, useState } from "react";
import { Link, useSearchParams } from "@/lib/router-compat";
import { formatDistanceToNow } from "date-fns";
import { Megaphone, ExternalLink, Plus, RefreshCw, Pause, Play, Pencil, Trash2, Coins, AlertTriangle, Loader2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useWorkspaceId } from "@/hooks/useWorkspaceId";
import { useWorkspaceRole } from "@/hooks/useWorkspaceRole";
import { useAdCampaigns, useAdConnections, useSyncAdConnection, type AdCampaign } from "@/hooks/useAds";
import { useDeleteCampaignDraft, useSetCampaignStatus, useUpdateCampaignBudget } from "@/hooks/useAdCampaignBuilder";
import { AdsEmptyState, ProviderBadge, StatusPill } from "@/components/ads/AdsPrimitives";
import { CampaignBuilder } from "@/components/ads/CampaignBuilder";
import { formatMoney } from "@/lib/ads/metrics";
import { isBudgetIncrease } from "@/lib/ads/campaignRules";

const isLaunched = (c: AdCampaign) => !!c.external_campaign_id && !c.external_campaign_id.startsWith("draft-");

export default function AdsCampaigns() {
  const workspaceId = useWorkspaceId();
  const { isAdmin } = useWorkspaceRole();
  const { data: campaigns = [], isLoading } = useAdCampaigns(workspaceId);
  const { data: connections = [] } = useAdConnections(workspaceId);
  const meta = connections.find((c) => c.provider === "meta" && !c.is_demo && c.status !== "disconnected");
  const sync = useSyncAdConnection();
  const setStatus = useSetCampaignStatus();
  const updateBudget = useUpdateCampaignBudget();
  const del = useDeleteCampaignDraft();
  const [params, setParams] = useSearchParams();
  const [builder, setBuilder] = useState<{ open: boolean; campaign: AdCampaign | null }>({ open: false, campaign: null });
  const [budgetFor, setBudgetFor] = useState<AdCampaign | null>(null);
  const [budgetValue, setBudgetValue] = useState("");
  const [confirm, setConfirm] = useState<{ kind: "resume" | "increase" | "delete"; c: AdCampaign } | null>(null);
  const q = params.get("q") ?? "";
  const status = params.get("status") ?? "all";
  const set = (k: string, v: string) => setParams((p) => { v && v !== "all" ? p.set(k, v) : p.delete(k); return p; }, { replace: true });

  const rows = useMemo(() => campaigns.filter((c) =>
    (status === "all" || c.status === status) && c.name.toLowerCase().includes(q.toLowerCase())), [campaigns, q, status]);

  function saveBudget(confirmed = false) {
    if (!budgetFor) return;
    const amount = Number(budgetValue);
    if (!(amount > 0)) return;
    if (!confirmed && isBudgetIncrease(Number(budgetFor.budget_amount), amount)) { setConfirm({ kind: "increase", c: budgetFor }); return; }
    updateBudget.mutate({ campaignId: budgetFor.id, amount, confirmIncrease: confirmed }, { onSuccess: () => setBudgetFor(null) });
  }

  return (
    <div className="space-y-4 pb-10">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Paid campaigns</h1>
          <p className="text-sm text-muted-foreground">
            Create and manage Facebook &amp; Instagram campaigns. Ad spend is billed by Meta to your own ad account, separately from your NexusFlo24 plan.
          </p>
          {meta && <p className="mt-1 text-xs text-muted-foreground">Last synced from Meta: {meta.last_sync_at ? formatDistanceToNow(new Date(meta.last_sync_at), { addSuffix: true }) : "never"} · updates every 6 hours</p>}
        </div>
        <div className="flex gap-2">
          {meta && <Button variant="outline" onClick={() => sync.mutate({ workspaceId, provider: "meta" })} disabled={sync.isPending}>
            {sync.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}Sync now</Button>}
          {isAdmin && <Button onClick={() => setBuilder({ open: true, campaign: null })} disabled={!meta}><Plus className="mr-2 h-4 w-4" />New campaign</Button>}
        </div>
      </div>
      {meta?.last_error && (
        <div className="flex gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{meta.last_error} If NexusFlo24 can't reach Meta, ads already running keep spending — pause them directly in <a className="underline" href="https://adsmanager.facebook.com" target="_blank" rel="noreferrer">Meta Ads Manager</a>.</span>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Input className="max-w-xs" placeholder="Search campaigns" value={q} onChange={(e) => set("q", e.target.value)} />
        <Select value={status} onValueChange={(v) => set("status", v)}>
          <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
          <SelectContent className="z-[70]">
            {["all", "active", "in_review", "paused", "draft", "needs_attention", "failed", "ended"].map((s) => <SelectItem key={s} value={s} className="capitalize">{s === "all" ? "All statuses" : s.replace(/_/g, " ")}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      {isLoading ? (
        <Skeleton className="h-48 w-full rounded-xl" />
      ) : campaigns.length === 0 ? (
        <AdsEmptyState
          icon={Megaphone}
          title="No campaigns yet"
          description={meta ? "Sync to bring in your existing Meta campaigns, or create a new one." : "Connect Meta to bring in your campaigns or create new ones."}
          action={meta ? (isAdmin ? <Button onClick={() => setBuilder({ open: true, campaign: null })}>New campaign</Button> : undefined) : <Button asChild><Link to="../accounts">Connect an ad account</Link></Button>}
        />
      ) : (
        <Card className="border-border/60">
          <CardContent className="overflow-x-auto p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Campaign</TableHead><TableHead>Channel</TableHead><TableHead>Status</TableHead>
                  <TableHead>Objective</TableHead><TableHead className="text-right">Budget</TableHead><TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.length === 0 ? (
                  <TableRow><TableCell colSpan={6} className="py-8 text-center text-sm text-muted-foreground">No campaigns match these filters.</TableCell></TableRow>
                ) : rows.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="max-w-xs">
                      <div className="font-medium">{c.name}{c.is_demo && <span className="ml-2 text-[10px] uppercase text-muted-foreground">sample</span>}
                        {c.source === "nexusflo" && <span className="ml-2 text-[10px] uppercase text-primary">built here</span>}</div>
                      {(c.last_error || c.review_feedback) && <div className="mt-0.5 text-xs text-destructive">{c.review_feedback || c.last_error}</div>}
                    </TableCell>
                    <TableCell><ProviderBadge provider={c.provider} /></TableCell>
                    <TableCell><StatusPill status={c.status} /></TableCell>
                    <TableCell className="text-sm text-muted-foreground">{c.objective?.replace("OUTCOME_", "").toLowerCase() ?? "—"}</TableCell>
                    <TableCell className="text-right text-sm">{formatMoney(Number(c.budget_amount), c.currency)} / {c.budget_type === "lifetime" ? "total" : "day"}</TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        {isAdmin && !c.is_demo && ["draft", "failed"].includes(c.status) && (
                          <Button size="sm" variant="outline" onClick={() => setBuilder({ open: true, campaign: c })}><Pencil className="mr-1 h-3.5 w-3.5" />{c.status === "failed" ? "Fix & relaunch" : "Edit & launch"}</Button>)}
                        {isAdmin && !c.is_demo && c.status === "draft" && (
                          <Button size="icon" variant="ghost" aria-label="Delete draft" onClick={() => setConfirm({ kind: "delete", c })}><Trash2 className="h-4 w-4" /></Button>)}
                        {isAdmin && !c.is_demo && isLaunched(c) && ["active", "in_review"].includes(c.status) && (
                          <Button size="sm" variant="outline" disabled={setStatus.isPending} onClick={() => setStatus.mutate({ campaignId: c.id, status: "paused" })}><Pause className="mr-1 h-3.5 w-3.5" />Pause</Button>)}
                        {isAdmin && !c.is_demo && isLaunched(c) && c.status === "paused" && (
                          <Button size="sm" variant="outline" disabled={setStatus.isPending} onClick={() => setConfirm({ kind: "resume", c })}><Play className="mr-1 h-3.5 w-3.5" />Resume</Button>)}
                        {isAdmin && !c.is_demo && isLaunched(c) && !["ended"].includes(c.status) && (
                          <Button size="icon" variant="ghost" aria-label="Change budget" onClick={() => { setBudgetFor(c); setBudgetValue(String(c.budget_amount)); }}><Coins className="h-4 w-4" /></Button>)}
                        {c.external_url && <Button size="icon" variant="ghost" asChild><a href={c.external_url} target="_blank" rel="noreferrer" aria-label="Open in Meta Ads Manager"><ExternalLink className="h-4 w-4" /></a></Button>}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      <CampaignBuilder open={builder.open} onOpenChange={(o) => setBuilder((b) => ({ ...b, open: o }))} workspaceId={workspaceId} campaign={builder.campaign} />

      <Dialog open={!!budgetFor} onOpenChange={(o) => !o && setBudgetFor(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Change budget</DialogTitle>
            <DialogDescription>{budgetFor?.budget_type === "lifetime" ? "Lifetime budget: the total for the whole campaign." : "Daily budget: roughly what Meta spends per day."}</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5"><Label htmlFor="budget-new">New amount ({budgetFor?.currency})</Label>
            <Input id="budget-new" type="number" min={1} step="0.01" value={budgetValue} onChange={(e) => setBudgetValue(e.target.value)} /></div>
          <DialogFooter><Button onClick={() => saveBudget()} disabled={updateBudget.isPending || !(Number(budgetValue) > 0)}>Save budget</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent className="z-[70]">
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm?.kind === "resume" ? "Resume spending?" : confirm?.kind === "increase" ? "Increase the budget?" : "Delete this draft?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirm?.kind === "resume" && `"${confirm.c.name}" will start spending again at ${formatMoney(Number(confirm.c.budget_amount), confirm.c.currency)} ${confirm.c.budget_type === "lifetime" ? "in total" : "per day"}.`}
              {confirm?.kind === "increase" && `"${confirm.c.name}" could spend more: from ${formatMoney(Number(confirm.c.budget_amount), confirm.c.currency)} to ${formatMoney(Number(budgetValue), confirm.c.currency)} ${confirm.c.budget_type === "lifetime" ? "in total" : "per day"}.`}
              {confirm?.kind === "delete" && "The draft was never sent to Meta, so nothing is running."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => {
              if (!confirm) return;
              if (confirm.kind === "resume") setStatus.mutate({ campaignId: confirm.c.id, status: "active", confirmSpend: true });
              if (confirm.kind === "increase") saveBudget(true);
              if (confirm.kind === "delete") del.mutate(confirm.c.id);
              setConfirm(null);
            }}>{confirm?.kind === "delete" ? "Delete draft" : "Confirm"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
