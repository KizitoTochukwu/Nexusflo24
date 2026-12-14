import { useState } from "react";
import { Loader2, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { runNexusCapability } from "@/hooks/useNexusAi";
import { parseAdCopyVariants, type AdCopyVariant } from "@/lib/ads/campaignRules";

const TONES = {
  direct: "Direct and results-focused",
  friendly: "Friendly and conversational",
  premium: "Premium and confident",
  urgent: "Timely (only mention deadlines I gave)",
} as const;

/** Inline Nexus AI helper: drafts three ad copy options; nothing changes until the user picks one. */
export function AdCopyAssistant({ workspaceId, campaignName, destinationUrl, onApply, onClose }: {
  workspaceId: string; campaignName: string; destinationUrl: string;
  onApply: (v: AdCopyVariant) => void; onClose: () => void;
}) {
  const [offer, setOffer] = useState("");
  const [tone, setTone] = useState<keyof typeof TONES>("direct");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [variants, setVariants] = useState<AdCopyVariant[]>([]);

  async function generate() {
    setBusy(true); setError(null);
    try {
      const prompt = [
        `What I'm promoting and who it's for: ${offer.trim()}`,
        campaignName.trim() && `Campaign name: ${campaignName.trim()}`,
        destinationUrl.trim() && `Landing page: ${destinationUrl.trim()}`,
        `Tone: ${TONES[tone]}`,
      ].filter(Boolean).join("\n");
      const reply = await runNexusCapability({ workspaceId, capability: "ad_copy", prompt, context: { route: "ads/campaign-builder" } });
      const list = parseAdCopyVariants(reply);
      if (!list.length) throw new Error("Nexus AI didn't return usable ad copy. Add a little more detail and try again.");
      setVariants(list);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <div className="space-y-3 rounded-lg border border-accent/40 bg-accent/5 p-3">
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-1.5 text-sm font-semibold"><Sparkles className="h-4 w-4 text-accent" />Write ad copy with Nexus AI</p>
        <Button type="button" variant="ghost" size="icon" className="h-7 w-7" aria-label="Close ad copy assistant" onClick={onClose} disabled={busy}><X className="h-4 w-4" /></Button>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="ai-offer">What are you promoting, and who is it for?</Label>
        <Textarea id="ai-offer" rows={3} maxLength={1200} value={offer} onChange={(e) => setOffer(e.target.value)} disabled={busy}
          placeholder="e.g. £49 live online course teaching small business owners to make promo videos with AI. Includes 20 lessons and a live class." />
        <p className="text-xs text-muted-foreground">Include real prices, dates and details — the AI won't make any up.</p>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-[200px] flex-1 space-y-1.5"><Label>Tone</Label>
          <Select value={tone} onValueChange={(v) => setTone(v as keyof typeof TONES)} disabled={busy}>
            <SelectTrigger aria-label="Tone"><SelectValue /></SelectTrigger>
            <SelectContent className="z-[70]">{Object.entries(TONES).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
          </Select></div>
        <Button type="button" onClick={generate} disabled={busy || offer.trim().length < 10}>
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}{variants.length ? "Write new options" : "Write 3 options"}
        </Button>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {variants.length > 0 && (
        <div className="grid gap-2 md:grid-cols-3">
          {variants.map((v, i) => (
            <div key={i} className="flex flex-col gap-2 rounded-md border bg-background p-3 text-sm">
              {v.angle && <span className="w-fit rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">{v.angle}</span>}
              <p className="font-semibold leading-snug">{v.headline}</p>
              <p className="whitespace-pre-line text-xs text-muted-foreground">{v.primary_text}</p>
              {v.description && <p className="text-xs italic text-muted-foreground">{v.description}</p>}
              <Button type="button" size="sm" variant="outline" className="mt-auto" onClick={() => onApply(v)}>Use this option</Button>
            </div>
          ))}
        </div>
      )}
      <p className="text-[11px] text-muted-foreground">AI draft — check it's accurate before launching.</p>
    </div>
  );
}
