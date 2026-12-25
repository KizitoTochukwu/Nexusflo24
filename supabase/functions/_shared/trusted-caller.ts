// Shared caller checks for backend functions.
//
// A "trusted" caller is another backend function (service-role bearer), the
// scheduler (cron secret bearer) or a database trigger (x-internal-secret,
// checked against the key the database keeps privately). Everything else is a
// browser/phone caller and must prove who they are with their session.
import { requireInternalCaller } from "./internal-auth.ts";

function bearerToken(req: Request): string {
  const auth = req.headers.get("authorization") || req.headers.get("Authorization") || "";
  return auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
}

export async function isTrustedCaller(req: Request, admin: any): Promise<boolean> {
  if (requireInternalCaller(req) === null) return true;

  const token = bearerToken(req);
  const cronSecrets = [Deno.env.get("LOVABLE_CRON_SECRET"), Deno.env.get("LOVABLE_CRON_SECRET_PREVIOUS")]
    .filter((s): s is string => !!s && s.length >= 16);
  if (token && cronSecrets.includes(token)) return true;

  const provided = req.headers.get("x-internal-secret") || "";
  if (provided.length >= 32) {
    try {
      const { data } = await admin.rpc("verify_internal_trigger_key", { _candidate: provided });
      if (data === true) return true;
    } catch (_e) {
      // fall through
    }
  }
  return false;
}

export interface Caller {
  id: string;
  /** Lower-cased sign-in email, only when it has been confirmed. */
  verifiedEmail: string | null;
}

/** The signed-in user behind the request, or null. Never trusts body fields. */
export async function getCaller(req: Request, admin: any): Promise<Caller | null> {
  const token = bearerToken(req);
  if (!token || token.split(".").length !== 3) return null;
  try {
    const { data, error } = await admin.auth.getClaims(token);
    const sub = data?.claims?.sub as string | undefined;
    if (error || !sub || data?.claims?.role !== "authenticated") return null;
    let verifiedEmail: string | null = null;
    try {
      const { data: u } = await admin.auth.admin.getUserById(sub);
      if (u?.user?.email && u.user.email_confirmed_at) verifiedEmail = u.user.email.toLowerCase();
    } catch (_e) { /* email stays unverified */ }
    return { id: sub, verifiedEmail };
  } catch (_e) {
    return null;
  }
}

export async function isPlatformAdmin(admin: any, userId: string): Promise<boolean> {
  try {
    const { data } = await admin.rpc("has_role", { _user_id: userId, _role: "admin" });
    return data === true;
  } catch (_e) {
    return false;
  }
}

export async function isWorkspaceMember(admin: any, userId: string, workspaceId: string): Promise<boolean> {
  if (!userId || !workspaceId) return false;
  try {
    const { data } = await admin.rpc("is_workspace_member", { _user_id: userId, _workspace_id: workspaceId });
    return data === true;
  } catch (_e) {
    return false;
  }
}

export async function isWorkspaceAdmin(admin: any, userId: string, workspaceId: string): Promise<boolean> {
  if (!userId || !workspaceId) return false;
  try {
    const { data } = await admin.rpc("is_workspace_admin", { _user_id: userId, _workspace_id: workspaceId });
    return data === true;
  } catch (_e) {
    return false;
  }
}

export function denied(status: 401 | 403, corsHeaders: Record<string, string>, message?: string): Response {
  return new Response(JSON.stringify({ error: message ?? (status === 401 ? "Unauthorized" : "Forbidden") }), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

/**
 * Trusted caller, or a signed-in member (or platform admin) of the workspace.
 * Returns a Response to send back when the caller is refused, otherwise the
 * caller (null for trusted callers).
 */
export async function requireTrustedOrMember(
  req: Request,
  admin: any,
  workspaceId: string,
  corsHeaders: Record<string, string>,
): Promise<{ refused: Response } | { refused: null; trusted: boolean; caller: Caller | null }> {
  if (await isTrustedCaller(req, admin)) return { refused: null, trusted: true, caller: null };
  const caller = await getCaller(req, admin);
  if (!caller) return { refused: denied(401, corsHeaders) };
  if (await isWorkspaceMember(admin, caller.id, workspaceId) || await isPlatformAdmin(admin, caller.id)) {
    return { refused: null, trusted: false, caller };
  }
  return { refused: denied(403, corsHeaders) };
}

/** True when the phone already belongs to this workspace's records. */
export async function phoneKnownToWorkspace(admin: any, workspaceId: string, e164: string): Promise<boolean> {
  const digits = e164.replace(/\D/g, "");
  if (digits.length < 7) return false;
  const tail = `%${digits.slice(-9)}`;
  const checks = await Promise.all([
    admin.from("leads").select("id").eq("workspace_id", workspaceId).ilike("phone", tail).limit(1),
    admin.from("contacts").select("id").eq("workspace_id", workspaceId).ilike("phone", tail).limit(1),
    admin.from("whatsapp_messages").select("id").eq("workspace_id", workspaceId).eq("phone_number", e164).limit(1),
    admin.from("sms_logs").select("id").eq("workspace_id", workspaceId).eq("to_number", e164).eq("direction", "inbound").limit(1),
  ]);
  return checks.some((r: any) => Array.isArray(r.data) && r.data.length > 0);
}
