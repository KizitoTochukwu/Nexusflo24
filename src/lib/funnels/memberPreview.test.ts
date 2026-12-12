import { describe, expect, it } from "vitest";
import { shouldAttemptMemberPreview } from "./memberPreview";

describe("member funnel preview access", () => {
  it("allows a signed-in user to request a workspace-member preview", () => {
    expect(shouldAttemptMemberPreview(true, true)).toBe(true);
  });

  it("does not attempt a member preview for a signed-out visitor", () => {
    expect(shouldAttemptMemberPreview(true, false)).toBe(false);
  });

  it("does not turn an ordinary public link into a member preview", () => {
    expect(shouldAttemptMemberPreview(false, true)).toBe(false);
  });

  it("keeps ordinary public access unchanged for signed-out visitors", () => {
    expect(shouldAttemptMemberPreview(false, false)).toBe(false);
  });
});
