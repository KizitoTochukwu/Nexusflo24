import { describe, expect, it } from "vitest";
import { togglePreset, DESCRIPTION_MAX } from "./stylePresets";

describe("style presets", () => {
  it("appends a cue without overwriting the user's own words", () => {
    expect(togglePreset("Serum on a shelf", "Slow orbit.")).toBe("Serum on a shelf Slow orbit.");
  });
  it("removes the cue on a second click, keeping the rest", () => {
    expect(togglePreset("Serum on a shelf Slow orbit.", "Slow orbit.")).toBe("Serum on a shelf");
  });
  it("leaves the description unchanged when the cue would exceed the limit", () => {
    const long = "a".repeat(DESCRIPTION_MAX - 3);
    expect(togglePreset(long, "Slow orbit.")).toBe(long);
  });
});
