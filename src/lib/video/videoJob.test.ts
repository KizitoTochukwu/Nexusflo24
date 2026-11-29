import { describe, expect, it } from "vitest";
import { canGenerateVideo, estimatedVideoProgress } from "./videoJob";
import { canExpireLock, isVideoFilename, ownsJobLock } from "../../../supabase/functions/generate-promo-video/jobState";

describe("video generation safeguards", () => {
  it("requires a photo, product name and five-character description for promos", () => {
    expect(canGenerateVideo(null, "promo", "Serum", "Bright scene")).toBe(false);
    expect(canGenerateVideo("photo", "promo", " ", "Bright scene")).toBe(false);
    expect(canGenerateVideo("photo", "promo", "Serum", "four")).toBe(false);
    expect(canGenerateVideo("photo", "promo", "Serum", "light")).toBe(true);
  });
  it("keeps animation descriptions optional but still requires a photo", () => {
    expect(canGenerateVideo("photo", "animate", "", "")).toBe(true);
    expect(canGenerateVideo(null, "animate", "", "")).toBe(false);
  });
  it("advances the display estimate across four minutes without reporting completion", () => {
    expect(estimatedVideoProgress(0)).toBe(10);
    expect(estimatedVideoProgress(120_000)).toBe(50);
    expect(estimatedVideoProgress(240_000)).toBe(90);
    expect(estimatedVideoProgress(600_000)).toBe(90);
  });
  it("never expires a known in-flight job merely because ten minutes elapsed", () => {
    expect(canExpireLock({ at: 0, by: "admin", request_id: "request", video_id: "video" }, 600_001)).toBe(false);
  });
  it("expires an untracked request only after ten minutes", () => {
    const lock = { at: 0, by: "admin", request_id: "request" };
    expect(canExpireLock(lock, 599_999)).toBe(false);
    expect(canExpireLock(lock, 600_000)).toBe(true);
  });
  it("only allows the matching video to clear its own lock", () => {
    const lock = { at: 0, by: "admin", request_id: "request", video_id: "new-video" };
    expect(ownsJobLock(lock, "old-video")).toBe(false);
    expect(ownsJobLock(lock, "new-video")).toBe(true);
    expect(ownsJobLock(null, "new-video")).toBe(false);
  });
  it("restricts deletion to a video basename, excluding paths and lock files", () => {
    expect(isVideoFilename("video-123.mp4")).toBe(true);
    expect(isVideoFilename("../another-workspace/video.mp4")).toBe(false);
    expect(isVideoFilename(".lock.json")).toBe(false);
    expect(isVideoFilename("video.json")).toBe(false);
  });
});