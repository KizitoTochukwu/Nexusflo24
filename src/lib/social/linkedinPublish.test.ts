// Exercise the same provider helper used by both the scheduled and immediate publishers.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { encryptMeta } from "../../../supabase/functions/_shared/meta-crypto";
import { pageId, publishLinkedIn, verifyLinkedInPage } from "../../../supabase/functions/_shared/linkedinPublish";
import { publishDestination } from "../../../supabase/functions/_shared/socialPublish";

declare global { const Deno: { env: { get(name: string): string | undefined } }; }

const fetchMock = vi.fn();
const post = { caption: "Scheduled workshop", media_urls: [], link_url: "https://nexusflo24.com" };
const dest = { workspace_id: "workspace", network: "linkedin", caption_override: "Page caption", target_id: null };
let connection: any;
let download: any;
function admin() {
  const chain: any = { select: () => chain, eq: () => chain, maybeSingle: async () => ({ data: connection }) };
  return { from: () => chain, storage: { from: () => ({ download }) } };
}
function response(data: any, status = 200, headers: any = {}) { return new Response(JSON.stringify(data), { status, headers }); }
beforeEach(async () => {
  vi.stubGlobal("crypto", webcrypto);
  vi.stubGlobal("Deno", { env: { get: () => "test-only-encryption-key" } });
  vi.stubGlobal("AbortSignal", { timeout: () => undefined });
  vi.stubGlobal("fetch", fetchMock);
  connection = { status: "connected", is_demo: false, external_business_id: "123", business_name: "Test Page", credentials_encrypted: await encryptMeta(JSON.stringify({ access_token: "fixture-only" }), "test-only-encryption-key") };
  download = vi.fn(async () => ({ data: new Blob(["fixture-media"]) }));
});
afterEach(() => { fetchMock.mockReset(); vi.unstubAllGlobals(); });
describe("LinkedIn workspace Page publishing", () => {
  it("accepts only a numeric Page or organization URN", () => {
    expect(pageId("urn:li:organization:123")).toBe("123");
    expect(() => pageId("https://linkedin.com/company/test")).toThrow("numeric");
  });
  it("verifies write access without a public post", async () => {
    fetchMock.mockResolvedValue(response({ value: { image: "urn:li:image:test", uploadUrl: "https://www.linkedin.com/upload" } }));
    await verifyLinkedInPage("fixture-only", "123");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]![0]).toContain("images?action=initializeUpload");
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({ initializeUploadRequest: { owner: "urn:li:organization:123" } });
  });
  it("publishes with Page author, caption override, link and confirmed remote ID", async () => {
    fetchMock.mockResolvedValue(response({}, 201, { "x-restli-id": "urn:li:share:123" }));
    const result = await publishLinkedIn(admin(), post, dest);
    expect(result.external_post_id).toBe("urn:li:share:123");
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toMatchObject({ author: "urn:li:organization:123", commentary: "Page caption\n\nhttps://nexusflo24.com", lifecycleState: "PUBLISHED" });
  });
  it.each(["disconnected", "needs_attention"])("rejects %s connections before sending", async status => {
    connection.status = status;
    await expect(publishLinkedIn(admin(), post, dest)).rejects.toThrow("Connect your LinkedIn Page");
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("does not use sample credentials or an expired token", async () => {
    connection.is_demo = true;
    await expect(publishLinkedIn(admin(), post, dest)).rejects.toThrow("Connect your LinkedIn Page");
    connection.is_demo = false; connection.token_expires_at = "2020-01-01T00:00:00Z";
    await expect(publishLinkedIn(admin(), post, dest)).rejects.toThrow("expired");
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("rejects cross-workspace media before reading or sending it", async () => {
    await expect(publishLinkedIn(admin(), { ...post, media_urls: ["other/file.jpg"] }, dest)).rejects.toThrow("workspace");
    expect(download).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("never publishes to a replacement Page when a target is pinned", async () => {
    await expect(publishLinkedIn(admin(), post, { ...dest, target_id: "456" })).rejects.toThrow("different LinkedIn Page");
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("uploads an image and includes its confirmed media ID", async () => {
    fetchMock.mockResolvedValueOnce(response({ value: { image: "urn:li:image:123", uploadUrl: "https://www.linkedin.com/upload" } }))
      .mockResolvedValueOnce(new Response(null, { status: 201 }))
      .mockResolvedValueOnce(response({ status: "AVAILABLE" }))
      .mockResolvedValueOnce(response({}, 201, { "x-restli-id": "urn:li:share:123" }));
    await publishLinkedIn(admin(), { ...post, media_urls: ["workspace/photo.jpg"] }, dest);
    expect(fetchMock.mock.calls[1]![1].method).toBe("PUT");
    expect(JSON.parse(fetchMock.mock.calls[3]![1].body).content.media.id).toBe("urn:li:image:123");
  });
  it("uploads and finalizes video parts before creating the post", async () => {
    fetchMock.mockResolvedValueOnce(response({ value: { video: "urn:li:video:123", uploadToken: "", uploadInstructions: [{ uploadUrl: "https://www.linkedin.com/upload", firstByte: 0, lastByte: 12 }] } }))
      .mockResolvedValueOnce(new Response(null, { headers: { etag: "part-one" } }))
      .mockResolvedValueOnce(response({}))
      .mockResolvedValueOnce(response({ status: "AVAILABLE" }))
      .mockResolvedValueOnce(response({}, 201, { "x-restli-id": "urn:li:share:123" }));
    await publishLinkedIn(admin(), { ...post, media_urls: ["workspace/video.mp4"] }, dest);
    expect(JSON.parse(fetchMock.mock.calls[2]![1].body).finalizeUploadRequest.uploadedPartIds).toEqual(["part-one"]);
    expect(JSON.parse(fetchMock.mock.calls[4]![1].body).content.media.id).toBe("urn:li:video:123");
  });
  it("does not expose provider error content", async () => {
    fetchMock.mockResolvedValue(response({ message: "provider-echo-must-not-be-exposed" }, 403));
    await expect(verifyLinkedInPage("fixture-only", "123")).rejects.toThrow("w_organization_social");
  });
  it("never calls LinkedIn for an already published destination", async () => {
    const db = { from: vi.fn() };
    expect(await publishDestination(db, { ...dest, status: "published" } as any)).toBe("published");
    expect(db.from).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});