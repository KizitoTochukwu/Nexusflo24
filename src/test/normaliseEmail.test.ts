import { describe, expect, it } from "vitest";
import { normaliseEmail } from "@/lib/auth/normaliseEmail";

describe("normaliseEmail", () => {
  it("removes surrounding spaces and lowercases", () => {
    expect(normaliseEmail("  Kizito@NexusFlo24.com ")).toBe("kizito@nexusflo24.com");
  });
  it("treats a spaces-only entry as empty", () => {
    expect(normaliseEmail("   ")).toBe("");
  });
});
