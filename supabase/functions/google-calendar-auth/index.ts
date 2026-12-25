import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPES = "https://www.googleapis.com/auth/calendar";

const jsonRes = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const htmlRes = (heading: string) =>
  new Response(`<html><body><h2>${heading}</h2><script>setTimeout(()=>window.close(),3000)</script></body></html>`, {
    headers: { "Content-Type": "text/html" },
  });

const enc = new TextEncoder();
const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** Signs the sign-in state so the callback can prove it came from our own start step. */
async function signState(payload: string): Promise<string> {
  const secret = Deno.env.get("OAUTH_STATE_ENCRYPTION_KEY") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const key = await crypto.subtle.importKey(
    "raw", enc.encode(`google-calendar-state:${secret}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  return b64url(new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(payload))));
}

function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** The signed-in user, or null. */
async function signedInUser(req: Request, supabaseUrl: string): Promise<{ id: string } | null> {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return null;
  const supabase = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data, error } = await supabase.auth.getClaims(authHeader.replace(/^Bearer\s+/i, ""));
  const sub = data?.claims?.sub as string | undefined;
  if (error || !sub || data?.claims?.role !== "authenticated") return null;
  return { id: sub };
}

async function canUseWorkspace(adminSb: any, userId: string, workspaceId: string | null | undefined): Promise<boolean> {
  if (!workspaceId) return false;
  const { data: isMember } = await adminSb.rpc("is_workspace_member", { _user_id: userId, _workspace_id: workspaceId });
  if (isMember === true) return true;
  const { data: isAdmin } = await adminSb.rpc("has_role", { _user_id: userId, _role: "admin" });
  return isAdmin === true;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const url = new URL(req.url);
    const action = url.searchParams.get("action");

    const clientId = Deno.env.get("GOOGLE_CLIENT_ID");
    const clientSecret = Deno.env.get("GOOGLE_CLIENT_SECRET");
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    if (!clientId || !clientSecret) {
      return new Response(JSON.stringify({ error: "Google Calendar not configured" }), {
        status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const redirectUri = `${supabaseUrl}/functions/v1/google-calendar-auth?action=callback`;

    if (action === "start") {
      const user = await signedInUser(req, supabaseUrl);
      if (!user) return jsonRes({ error: "Unauthorized" }, 401);

      const body = await req.json();
      const { workspace_id, booking_page_id } = body;

      if (!workspace_id || !booking_page_id) {
        return jsonRes({ error: "Missing workspace_id or booking_page_id" }, 400);
      }

      // The caller must belong to the workspace, and the booking page must be in it.
      const adminSb = createClient(supabaseUrl, serviceRoleKey);
      if (!(await canUseWorkspace(adminSb, user.id, workspace_id))) return jsonRes({ error: "Forbidden" }, 403);
      const { data: page } = await adminSb.from("booking_pages").select("id")
        .eq("id", booking_page_id).eq("workspace_id", workspace_id).maybeSingle();
      if (!page) return jsonRes({ error: "Booking page not found" }, 404);

      // Signed state: the callback only accepts what this step issued.
      const payload = btoa(JSON.stringify({
        user_id: user.id,
        workspace_id,
        booking_page_id,
        ts: Date.now(),
      }));
      const state = `${payload}.${await signState(payload)}`;

      const authUrl = new URL(GOOGLE_AUTH_URL);
      authUrl.searchParams.set("client_id", clientId);
      authUrl.searchParams.set("redirect_uri", redirectUri);
      authUrl.searchParams.set("response_type", "code");
      authUrl.searchParams.set("scope", SCOPES);
      authUrl.searchParams.set("access_type", "offline");
      authUrl.searchParams.set("prompt", "consent");
      authUrl.searchParams.set("state", state);

      return new Response(JSON.stringify({ url: authUrl.toString() }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (action === "callback") {
      const code = url.searchParams.get("code");
      const stateParam = url.searchParams.get("state");
      const error = url.searchParams.get("error");

      if (error) {
        return htmlRes("Authorization denied");
      }

      if (!code || !stateParam) {
        return new Response(`<html><body><h2>Missing parameters</h2><script>window.close()</script></body></html>`, {
          headers: { "Content-Type": "text/html" },
        });
      }

      // Verify the signature before trusting anything inside the state.
      const [payload, signature] = stateParam.split(".");
      if (!payload || !signature || !sameText(signature, await signState(payload))) {
        return htmlRes("Invalid state");
      }
      let state: { user_id: string; workspace_id: string; booking_page_id: string; ts: number };
      try {
        state = JSON.parse(atob(payload));
      } catch {
        return htmlRes("Invalid state");
      }

      // Check state is not too old (10 min)
      if (!state?.ts || Date.now() - state.ts > 10 * 60 * 1000) {
        return htmlRes("Link expired");
      }

      // Re-check that the person who started this still belongs to the
      // workspace and that the booking page is in it.
      const guardSb = createClient(supabaseUrl, serviceRoleKey);
      if (!(await canUseWorkspace(guardSb, state.user_id, state.workspace_id))) return htmlRes("Not allowed");
      const { data: statePage } = await guardSb.from("booking_pages").select("id")
        .eq("id", state.booking_page_id).eq("workspace_id", state.workspace_id).maybeSingle();
      if (!statePage) return htmlRes("Booking page not found");

      // Exchange code for tokens
      const tokenRes = await fetch(GOOGLE_TOKEN_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: redirectUri,
          grant_type: "authorization_code",
        }),
      });

      const tokenData = await tokenRes.json();
      if (!tokenRes.ok || !tokenData.access_token) {
        console.error("Google token exchange failed:", tokenRes.status, tokenData?.error);
        return htmlRes("Token exchange failed");
      }

      const supabase = createClient(supabaseUrl, serviceRoleKey);

      const expiresAt = new Date(Date.now() + (tokenData.expires_in || 3600) * 1000).toISOString();

      // Upsert token row (one per workspace for now)
      const { data: tokenRow, error: insertErr } = await supabase
        .from("google_calendar_tokens")
        .upsert({
          workspace_id: state.workspace_id,
          user_id: state.user_id,
          access_token: tokenData.access_token,
          refresh_token: tokenData.refresh_token || "",
          token_expires_at: expiresAt,
          calendar_id: "primary",
        }, { onConflict: "workspace_id" })
        .select("id")
        .single();

      if (insertErr) {
        // If upsert on workspace_id doesn't work (no unique), do insert
        const { data: insertedRow, error: insertErr2 } = await supabase
          .from("google_calendar_tokens")
          .insert({
            workspace_id: state.workspace_id,
            user_id: state.user_id,
            access_token: tokenData.access_token,
            refresh_token: tokenData.refresh_token || "",
            token_expires_at: expiresAt,
            calendar_id: "primary",
          })
          .select("id")
          .single();

        if (insertErr2) {
          console.error("Failed to store Google token:", insertErr2.message);
          return htmlRes("Failed to store token");
        }

        // Link to booking page
        await supabase
          .from("booking_pages")
          .update({ google_token_id: insertedRow.id })
          .eq("id", state.booking_page_id)
          .eq("workspace_id", state.workspace_id);
      } else {
        // Link to booking page
        await supabase
          .from("booking_pages")
          .update({ google_token_id: tokenRow.id })
          .eq("id", state.booking_page_id)
          .eq("workspace_id", state.workspace_id);
      }

      // Return HTML that closes the popup and signals success
      return new Response(`
        <html><body>
          <h2>✅ Google Calendar connected!</h2>
          <p>You can close this window.</p>
          <script>
            if (window.opener) {
              window.opener.postMessage({ type: "GOOGLE_CALENDAR_CONNECTED" }, "*");
            }
            setTimeout(() => window.close(), 2000);
          </script>
        </body></html>
      `, { headers: { "Content-Type": "text/html" } });
    }

    // Disconnect action (called from frontend)
    if (action === "disconnect") {
      const user = await signedInUser(req, supabaseUrl);
      if (!user) return jsonRes({ error: "Unauthorized" }, 401);

      const body = await req.json();
      const { booking_page_id, token_id } = body;

      const adminSb = createClient(supabaseUrl, serviceRoleKey);

      // Unlink from booking page — only one in a workspace the caller belongs to.
      if (booking_page_id) {
        const { data: page } = await adminSb.from("booking_pages").select("id, workspace_id")
          .eq("id", booking_page_id).maybeSingle();
        if (!page || !(await canUseWorkspace(adminSb, user.id, page.workspace_id))) {
          return jsonRes({ error: "Forbidden" }, 403);
        }
        await adminSb.from("booking_pages").update({ google_token_id: null })
          .eq("id", booking_page_id).eq("workspace_id", page.workspace_id);
      }

      // Delete token — only one that belongs to a workspace the caller belongs to.
      if (token_id) {
        const { data: tokenRow } = await adminSb.from("google_calendar_tokens").select("id, workspace_id")
          .eq("id", token_id).maybeSingle();
        if (!tokenRow || !(await canUseWorkspace(adminSb, user.id, tokenRow.workspace_id))) {
          return jsonRes({ error: "Forbidden" }, 403);
        }
        await adminSb.from("google_calendar_tokens").delete()
          .eq("id", token_id).eq("workspace_id", tokenRow.workspace_id);
      }

      return jsonRes({ success: true });
    }

    // List calendars action
    if (action === "calendars") {
      const user = await signedInUser(req, supabaseUrl);
      if (!user) return jsonRes({ error: "Unauthorized" }, 401);

      const body = await req.json();
      const { token_id } = body;
      if (!token_id) return jsonRes({ error: "Missing token_id" }, 400);

      const adminSb = createClient(supabaseUrl, serviceRoleKey);
      const { data: tokenRow } = await adminSb
        .from("google_calendar_tokens")
        .select("*")
        .eq("id", token_id)
        .maybeSingle();

      // Same answer whether the connection is missing or belongs to someone else.
      if (!tokenRow || !(await canUseWorkspace(adminSb, user.id, tokenRow.workspace_id))) {
        return jsonRes({ error: "Token not found" }, 404);
      }

      // Refresh if needed
      let accessToken = tokenRow.access_token;
      if (new Date(tokenRow.token_expires_at) <= new Date(Date.now() + 60000)) {
        try {
          const res = await fetch("https://oauth2.googleapis.com/token", {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
              client_id: clientId,
              client_secret: clientSecret,
              refresh_token: tokenRow.refresh_token,
              grant_type: "refresh_token",
            }),
          });
          const data = await res.json();
          if (res.ok && data.access_token) {
            accessToken = data.access_token;
            await adminSb
              .from("google_calendar_tokens")
              .update({ access_token: data.access_token, token_expires_at: new Date(Date.now() + (data.expires_in || 3600) * 1000).toISOString() })
              .eq("id", token_id);
          } else {
            console.error("Google token refresh failed:", res.status, data);
            return new Response(JSON.stringify({
              error: "REAUTH_REQUIRED",
              message: "Your Google Calendar connection has expired. Please reconnect.",
              fallback: true,
              calendars: [],
            }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
          }
        } catch (e) {
          console.error("Token refresh error:", e);
          return new Response(JSON.stringify({
            error: "SERVICE_FAILED", fallback: true, calendars: [],
          }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
        }
      }

      let calRes: Response;
      try {
        calRes = await fetch("https://www.googleapis.com/calendar/v3/users/me/calendarList", {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
      } catch (e) {
        console.error("Google calendarList fetch threw:", e);
        return new Response(JSON.stringify({
          error: "SERVICE_FAILED", fallback: true, calendars: [],
        }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }

      if (!calRes.ok) {
        const errText = await calRes.text().catch(() => "");
        console.error("Google calendarList error:", calRes.status, errText);
        const needsReauth = calRes.status === 401 || calRes.status === 403;
        return new Response(JSON.stringify({
          error: needsReauth ? "REAUTH_REQUIRED" : "SERVICE_UNAVAILABLE",
          message: needsReauth
            ? "Your Google Calendar connection has expired. Please reconnect."
            : "Google Calendar is temporarily unavailable. Please try again.",
          fallback: true,
          calendars: [],
        }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }

      const calData = await calRes.json();
      const calendars = (calData.items || []).map((c: any) => ({
        id: c.id,
        summary: c.summary,
        primary: c.primary || false,
        backgroundColor: c.backgroundColor,
      }));

      return new Response(JSON.stringify({ calendars, selected: tokenRow.calendar_id }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Select calendar action
    if (action === "select-calendar") {
      const user = await signedInUser(req, supabaseUrl);
      if (!user) return jsonRes({ error: "Unauthorized" }, 401);

      const body = await req.json();
      const { token_id, calendar_id } = body;
      if (!token_id || typeof calendar_id !== "string" || !calendar_id || calendar_id.length > 300) {
        return jsonRes({ error: "Missing token_id or calendar_id" }, 400);
      }

      const adminSb = createClient(supabaseUrl, serviceRoleKey);
      const { data: tokenRow } = await adminSb.from("google_calendar_tokens").select("id, workspace_id")
        .eq("id", token_id).maybeSingle();
      if (!tokenRow || !(await canUseWorkspace(adminSb, user.id, tokenRow.workspace_id))) {
        return jsonRes({ error: "Token not found" }, 404);
      }
      await adminSb
        .from("google_calendar_tokens")
        .update({ calendar_id })
        .eq("id", token_id)
        .eq("workspace_id", tokenRow.workspace_id);

      return jsonRes({ success: true });
    }

    return new Response(JSON.stringify({ error: "Invalid action" }), {
      status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return new Response(JSON.stringify({ error: msg }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
