import { describe, expect, it } from "vitest";
import { validateSocialPost } from "./postRules";

const base = { caption: "Hello", overrides: {}, networks: ["facebook" as const], hasImage: false, scheduledAt: null };

describe("validateSocialPost", () => {
  it("accepts a text-only Facebook post", () => {
    expect(validateSocialPost(base)).toEqual([]);
  });
  it("requires an image for Instagram", () => {
    expect(validateSocialPost({ ...base, networks: ["instagram"] })).toContain("Instagram needs an image or video.");
  });
  it("enforces each network's caption limit using its own override", () => {
    const long = "a".repeat(2201);
    expect(validateSocialPost({ ...base, networks: ["facebook", "instagram"], hasImage: true, caption: long }))
      .toContain("Instagram captions can be at most 2,200 characters.");
    expect(validateSocialPost({ ...base, networks: ["facebook", "instagram"], hasImage: true, caption: long, overrides: { instagram: "short" } }))
      .toEqual([]);
  });
  it("rejects a publish time in the past", () => {
    expect(validateSocialPost({ ...base, scheduledAt: "2020-01-01T00:00:00Z" })).toContain("Pick a time in the future.");
  });
  it("requires at least one channel", () => {
    expect(validateSocialPost({ ...base, networks: [] })).toContain("Choose at least one channel.");
  });
});

import { isVideoPath } from "./postRules";
describe("isVideoPath", () => {
  it("detects video files by extension", () => {
    expect(isVideoPath("ws/a.mp4")).toBe(true);
    expect(isVideoPath("ws/a.MOV")).toBe(true);
    expect(isVideoPath("ws/a.jpg")).toBe(false);
  });
});
