/** Configured is not reachable: probe the separate calling service before claiming readiness. */
export async function voiceServiceReadiness(url: string, signingKey: string, request: typeof fetch = fetch) {
  const unavailable = { gateway_configured: false, gateway_reachable: false, realtime_configured: false };
  let base: URL;
  try { base = new URL(url); } catch { return unavailable; }
  if (base.protocol !== "https:" || signingKey.trim().length < 16) return unavailable;
  try {
    const response = await request(`${url.replace(/\/+$/, "")}/healthz`, { signal: AbortSignal.timeout(5000) });
    if (!response.ok) return { ...unavailable, gateway_configured: true };
    const health = await response.json();
    return {
      gateway_configured: true,
      gateway_reachable: health?.ok === true && health?.service === "nexusflo-voice-gateway",
      realtime_configured: health?.ok === true && health?.service === "nexusflo-voice-gateway" && health?.realtime_configured === true,
    };
  } catch { return { ...unavailable, gateway_configured: true }; }
}
