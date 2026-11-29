// Meta Marketing API helpers for a workspace's own connected Meta login.
import { decryptMeta } from "./meta-crypto.ts";

export const GRAPH = "https://graph.facebook.com/v22.0";

export class MetaError extends Error {
  constructor(message: string, public needsReconnect = false, public code?: number) { super(message); }
}

export async function graph(path: string, params: Record<string, unknown>, method: "GET" | "POST" = "GET") {
  const flat: Record<string, string> = {};
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null) continue;
    flat[k] = typeof v === "string" ? v : JSON.stringify(v);
  }
  const url = new URL(`${GRAPH}/${path}`);
  let res: Response;
  if (method === "GET") { url.search = new URLSearchParams(flat).toString(); res = await fetch(url); }
  else res = await fetch(url, { method: "POST", body: new URLSearchParams(flat) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.error) {
    const code = Number(data?.error?.code);
    const reconnect = [190, 102, 10, 200].includes(code) || (code > 200 && code < 300);
    throw new MetaError(
      reconnect
        ? "Meta didn't allow this. Reconnect Meta in Connected Accounts and approve ad management for your ad account."
        : (data?.error?.error_user_msg || data?.error?.message || `Meta request failed (${res.status})`),
      reconnect, code,
    );
  }
  return data;
}

export async function metaToken(admin: any, workspaceId: string): Promise<{ token: string; connectionId: string; scopes: string[] }> {
  const { data: conn } = await admin.from("ad_connections")
    .select("id, status, credentials_encrypted, is_demo, scopes")
    .eq("workspace_id", workspaceId).eq("provider", "meta").maybeSingle();
  if (!conn || conn.is_demo || !conn.credentials_encrypted) {
    throw new MetaError("Connect Meta in Social & Ads → Connected Accounts first.", true);
  }
  const key = Deno.env.get("OAUTH_STATE_ENCRYPTION_KEY");
  if (!key) throw new MetaError("Meta isn't configured on the server.");
  const { access_token } = JSON.parse(await decryptMeta(conn.credentials_encrypted, key));
  return { token: access_token, connectionId: conn.id, scopes: conn.scopes ?? [] };
}

/** Maps a Meta status to the dashboard's campaign status. */
export function mapStatus(status?: string, effective?: string): string {
  const e = (effective || status || "").toUpperCase();
  if (e === "ACTIVE") return "active";
  if (["PAUSED", "CAMPAIGN_PAUSED", "ADSET_PAUSED"].includes(e)) return "paused";
  if (["ARCHIVED", "DELETED"].includes(e)) return "ended";
  if (["IN_PROCESS", "PENDING_REVIEW", "PREAPPROVED"].includes(e)) return "in_review";
  if (["DISAPPROVED", "WITH_ISSUES"].includes(e)) return "needs_attention";
  return e.toLowerCase() || "paused";
}
