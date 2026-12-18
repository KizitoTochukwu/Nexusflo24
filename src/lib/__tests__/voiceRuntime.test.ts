import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { toolArguments } from "../../../supabase/functions/voice-tools/toolArguments";
import { redirectVoiceCall } from "../../../supabase/functions/_shared/voiceTransfer";
import { voiceServiceReadiness } from "../../../supabase/functions/_shared/voiceReadiness";
import { platform } from "../../../services/voice-gateway/src/platform";
import { transferStarted } from "../../../services/voice-gateway/src/transferResult";

beforeEach(() => vi.stubGlobal("AbortSignal", { timeout: () => undefined }));
afterEach(() => vi.unstubAllGlobals());

const call = { provider: "twilio", provider_call_id: `CA${"a".repeat(32)}`, status: "in_progress" };
const credentials = { account_sid: `AC${"b".repeat(32)}`, auth_token: "test-only-not-real" };
const request = (data: unknown, status = 200) => vi.fn().mockResolvedValue({ ok: status < 400, status, json: async () => data });

describe("Voice tool arguments", () => {
  it("sends the canonical args contract from the gateway", async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: true, text: async () => '{"ok":true}' });
    vi.stubGlobal("fetch", fetcher);
    await platform.tool("fixture-only", "call-id", "book_appointment", { name: "Caller", start_time: "2027-01-01T10:00:00Z" }, "event-id");
    expect(JSON.parse(fetcher.mock.calls[0]![1].body)).toEqual({ call_session_id: "call-id", tool: "book_appointment", args: { name: "Caller", start_time: "2027-01-01T10:00:00Z" }, idempotency_key: "event-id" });
  });
  it("preserves booking and callback values from the gateway and legacy input", () => {
    const args = { start_time: "2027-01-01T10:00:00Z", name: "Caller", phone: "+442012345678" };
    expect(toolArguments({ args })).toEqual(args);
    expect(toolArguments({ input: args })).toEqual(args);
  });
  it("prefers canonical args and rejects arrays or strings", () => {
    expect(toolArguments({ args: { reason: "human" }, input: { reason: "old" } })).toEqual({ reason: "human" });
    expect(() => toolArguments({ args: [] })).toThrow();
    expect(() => toolArguments({ input: "invalid" })).toThrow();
  });
});
describe("Telephone transfer", () => {
  it("redirects the existing call with a Dial instruction before success", async () => {
    const fetcher = request({ sid: call.provider_call_id, status: "in-progress" });
    await redirectVoiceCall(call, "+442012345678", credentials, fetcher);
    const [url, options] = fetcher.mock.calls[0]!;
    expect(url).toContain(`/Accounts/${credentials.account_sid}/Calls/${call.provider_call_id}.json`);
    expect(options.method).toBe("POST");
    expect(options.body.get("Twiml")).toContain("<Dial>+442012345678</Dial>");
  });
  it("fails on provider rejection instead of reporting a transfer", async () => {
    await expect(redirectVoiceCall(call, "+442012345678", credentials, request({}, 401))).rejects.toThrow("rejected (401)");
    await expect(redirectVoiceCall(call, "+442012345678", credentials, request({ sid: "other", status: "completed" }))).rejects.toThrow("not accepted");
  });
  it("rejects ended calls, invalid IDs, destinations and credentials without contacting Twilio", async () => {
    const fetcher = request({});
    for (const changed of [{ ...call, status: "completed" }, { ...call, provider_call_id: "not-a-call" }]) {
      await expect(redirectVoiceCall(changed, "+442012345678", credentials, fetcher)).rejects.toThrow();
    }
    await expect(redirectVoiceCall(call, "<Dial>bad</Dial>", credentials, fetcher)).rejects.toThrow();
    await expect(redirectVoiceCall(call, "+442012345678", {}, fetcher)).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("keeps rejected or disabled transfer tools in the conversation", () => {
    expect(transferStarted("transfer_call", { ok: false })).toBe(false);
    expect(transferStarted("transfer_call", { ok: true, transfer_to: "+442012345678" })).toBe(false);
    expect(transferStarted("transfer_call", { ok: true, transfer_started: true })).toBe(true);
    expect(transferStarted("request_callback", { ok: true, transfer_started: true })).toBe(false);
  });
});
describe("Voice service readiness", () => {
  it("never claims readiness for missing or insecure configuration", async () => {
    const fetcher = request({});
    expect((await voiceServiceReadiness("", "", fetcher)).gateway_reachable).toBe(false);
    expect((await voiceServiceReadiness("http://example.test", "a".repeat(32), fetcher)).gateway_configured).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("requires the right healthy service and separately reports the realtime key", async () => {
    const result = await voiceServiceReadiness("https://example.test", "a".repeat(32), request({ ok: true, service: "nexusflo-voice-gateway", realtime_configured: true }));
    expect(result).toEqual({ gateway_configured: true, gateway_reachable: true, realtime_configured: true });
    expect((await voiceServiceReadiness("https://example.test", "a".repeat(32), request({ ok: true, service: "other" }))).gateway_reachable).toBe(false);
  });
  it("shows configured but unavailable after a service failure", async () => {
    expect(await voiceServiceReadiness("https://example.test", "a".repeat(32), request({}, 503))).toEqual({ gateway_configured: true, gateway_reachable: false, realtime_configured: false });
  });
});
