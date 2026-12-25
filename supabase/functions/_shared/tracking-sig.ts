// Signs the lead/workspace/campaign ids placed in email tracking links, so
// only links this platform generated can trigger follow-up activity.
const encoder = new TextEncoder();

async function hmacHex(message: string): Promise<string> {
  const secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const key = await crypto.subtle.importKey(
    "raw", encoder.encode(`tracking-links:${secret}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function trackingSig(leadId: string, workspaceId: string, campaignId?: string | null): Promise<string> {
  return (await hmacHex(`${leadId}|${workspaceId}|${campaignId ?? ""}`)).slice(0, 32);
}

export async function verifyTrackingSig(
  sig: string | null, leadId: string, workspaceId: string, campaignId?: string | null,
): Promise<boolean> {
  if (!sig || sig.length !== 32) return false;
  const expected = await trackingSig(leadId, workspaceId, campaignId);
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
  return diff === 0;
}
