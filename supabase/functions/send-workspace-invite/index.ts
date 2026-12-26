import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );

    const token = authHeader.replace("Bearer ", "");
    const { data: claimsData, error: claimsErr } = await supabase.auth.getClaims(token);
    if (claimsErr || !claimsData?.claims) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    const userId = claimsData.claims.sub;

    const adminClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const { inviteId, workspaceId } = await req.json();

    if (!workspaceId || !inviteId) {
      return new Response(JSON.stringify({ error: "Missing fields" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    // Verify caller is admin
    const { data: isAdmin } = await adminClient.rpc("is_workspace_admin", { _user_id: userId, _workspace_id: workspaceId });
    if (!isAdmin) {
      return new Response(JSON.stringify({ error: "Access denied" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    // Get workspace name
    const { data: ws } = await adminClient.from("workspaces").select("name").eq("id", workspaceId).single();

    // Send invite email via Resend
    const resendKey = Deno.env.get("RESEND_API_KEY");
    const fromEmail = Deno.env.get("EMAIL_FROM") || "noreply@nexusflo24.com";

    if (resendKey) {
      const { data: invite } = await adminClient
        .from("workspace_invites")
        .select("token, email, role")
        .eq("id", inviteId)
        .eq("workspace_id", workspaceId)
        .maybeSingle();
      // The email only ever goes to the address saved on the invitation.
      if (!invite?.token || !invite.email) {
        return new Response(JSON.stringify({ error: "Invitation not found" }), { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      const email = String(invite.email);
      const role = ["owner", "admin", "member", "viewer", "manager", "editor"].includes(String(invite.role)) ? String(invite.role) : "member";
      const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));

      const acceptUrl = `${Deno.env.get("SUPABASE_URL")}/functions/v1/accept-invite?token=${invite?.token}`;

      await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: `NexusFlo24 <${fromEmail}>`,
          to: [email],
          subject: `You've been invited to ${ws?.name || "a workspace"} on NexusFlo24`,
          html: `<h2>You're invited!</h2><p>You've been invited to join <strong>${esc(ws?.name || "a workspace")}</strong> as a <strong>${role}</strong>.</p><p><a href="${acceptUrl}" style="display:inline-block;padding:12px 24px;background:#D4AF37;color:#0B1F3B;text-decoration:none;border-radius:6px;font-weight:bold;">Accept Invitation</a></p><p>This invitation expires in 7 days.</p>`,
        }),
      });
    }

    return new Response(JSON.stringify({ success: true }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (err: any) {
    console.error("send-workspace-invite error:", err);
    return new Response(JSON.stringify({ error: err.message }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
});
