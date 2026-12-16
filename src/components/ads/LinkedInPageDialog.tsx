import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

export default function LinkedInPageDialog({ open, onOpenChange, workspaceId }: { open: boolean; onOpenChange: (open: boolean) => void; workspaceId: string }) {
  const [id, setId] = useState("");
  const [token, setToken] = useState("");
  const [name, setName] = useState("");
  const [expiry, setExpiry] = useState("");
  const [error, setError] = useState("");
  const qc = useQueryClient();
  useEffect(() => { if (!open) { setToken(""); setError(""); } }, [open]);
  const connect = useMutation({
    mutationFn: async () => {
      setError("");
      const { data, error: requestError } = await supabase.functions.invoke("linkedin-page-connect", { body: {
        workspace_id: workspaceId, page_id: id.trim(), access_token: token.trim(), page_name: name.trim(), expires_at: expiry ? new Date(expiry).toISOString() : null,
      } });
      if (requestError) {
        if (requestError instanceof FunctionsHttpError) {
          const details = await requestError.context.json().catch(() => null);
          throw new Error(details?.error || "LinkedIn connection failed. Please retry.");
        }
        throw new Error("LinkedIn connection could not be reached. Please retry.");
      }
      if (!data?.connected) throw new Error(data?.error || "LinkedIn did not confirm the connection.");
    },
    onSuccess: () => {
      setToken("");
      qc.invalidateQueries({ queryKey: ["ad-connections", workspaceId] });
      qc.invalidateQueries({ queryKey: ["social-linkedin-posting", workspaceId] });
      toast.success("LinkedIn Page connected — no post was published");
      onOpenChange(false);
    },
    onError: (e: Error) => { setToken(""); setError(e.message); },
    // Never retain submitted tokens in mutation variables.
    gcTime: 0,
  });
  return <Dialog open={open} onOpenChange={v => { if (!connect.isPending) onOpenChange(v); }}>
    <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
      <DialogHeader><DialogTitle>Connect LinkedIn Page</DialogTitle>
        <DialogDescription>Connect your company Page for automatic scheduled posts. This does not enable LinkedIn paid ads.</DialogDescription>
      </DialogHeader>
      <form className="space-y-4" onSubmit={e => { e.preventDefault(); connect.mutate(); }}>
        <div className="space-y-1.5"><Label htmlFor="li-page-id">LinkedIn Page ID</Label><Input id="li-page-id" value={id} onChange={e => setId(e.target.value)} required placeholder="Numeric Page ID" autoComplete="off" /></div>
        <div className="space-y-1.5"><Label htmlFor="li-page-name">Page name (optional)</Label><Input id="li-page-name" value={name} onChange={e => setName(e.target.value)} maxLength={120} /></div>
        <div className="space-y-1.5"><Label htmlFor="li-token">LinkedIn access token</Label><Input id="li-token" type="password" value={token} onChange={e => setToken(e.target.value)} required autoComplete="new-password" />
          <p className="text-xs text-muted-foreground">Your token is encrypted before saving and is never shown again. Do not paste it into chat.</p></div>
        <div className="space-y-1.5"><Label htmlFor="li-expiry">Token expiry (optional, your local time)</Label><Input id="li-expiry" type="datetime-local" value={expiry} onChange={e => setExpiry(e.target.value)} />
          <p className="text-xs text-muted-foreground">Leave blank if unknown. Replace expired tokens here to resume posting.</p></div>
        <p className="text-xs text-muted-foreground">Requires LinkedIn Community Management access, the w_organization_social permission and a permitted Page role. Connecting verifies publishing access without uploading content or creating a public post.</p>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter><Button type="button" variant="outline" disabled={connect.isPending} onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="submit" disabled={connect.isPending || !id.trim() || !token.trim()}>{connect.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Verify and connect</Button></DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}