import { describe, it, expect } from "vitest";
import { campaignUtmTag, costPerEnquiry, isBudgetIncrease, isWorkspaceVideoPath, maxSpend, parseAdCopyVariants, toMinorUnits, validateCampaign, withUtm, type CampaignDraft } from "./campaignRules";

const base: CampaignDraft = {
  name: "AI Video course", ad_account_id: "acc", destination_url: "https://nexusflo24.com/academy",
  headline: "Learn AI video", primary_text: "Make videos fast", cta: "LEARN_MORE", image_path: "ws/x.jpg",
  countries: ["GB"], age_min: 18, age_max: 65, facebook_feed: true, instagram_feed: true,
  budget_type: "daily", budget_amount: 10, start_date: "2030-01-01", end_date: null,
};

describe("paid campaign rules", () => {
  it("converts budgets to minor units", () => {
    expect(toMinorUnits(10, "GBP")).toBe(1000);
    expect(toMinorUnits(1400, "NGN")).toBe(140000);
    expect(toMinorUnits(500, "JPY")).toBe(500);
  });
  it("adds tracking parameters and keeps existing query", () => {
    const u = withUtm("https://x.com/p?ref=1", "nf-tag");
    expect(u).toContain("ref=1");
    expect(u).toContain("utm_campaign=nf-tag");
    expect(u).toContain("utm_medium=paid_social");
  });
  it("builds a tag unique to the campaign", () => {
    expect(campaignUtmTag("AI Video!", "12345678-aaaa")).toBe("nf-ai-video-12345678");
  });
  it("requires an end date for lifetime budgets", () => {
    expect(validateCampaign({ ...base, budget_type: "lifetime" }, "2029-12-01")).toContain("A lifetime budget needs an end date.");
  });
  it("blocks launch with no placement", () => {
    expect(validateCampaign({ ...base, facebook_feed: false, instagram_feed: false }, "2029-12-01")).toContain("Choose Facebook, Instagram or both.");
  });
  it("accepts a complete campaign", () => {
    expect(validateCampaign(base, "2029-12-01")).toEqual([]);
  });
  it("computes maximum spend", () => {
    expect(maxSpend({ ...base, end_date: "2030-01-10" })).toBe(100);
    expect(maxSpend(base)).toBeNull();
    expect(maxSpend({ ...base, budget_type: "lifetime", budget_amount: 300 })).toBe(300);
  });
  it("flags budget increases only", () => {
    expect(isBudgetIncrease(10, 12)).toBe(true);
    expect(isBudgetIncrease(10, 8)).toBe(false);
  });
  it("shows cost per enquiry only for one currency with enquiries", () => {
    expect(costPerEnquiry(100, 4, ["GBP"])).toBe(25);
    expect(costPerEnquiry(100, 4, ["GBP", "NGN"])).toBeNull();
    expect(costPerEnquiry(100, 0, ["GBP"])).toBeNull();
  });
});

describe("video ads and AI copy", () => {
  it("needs a chosen clip for a video ad, not an image", () => {
    const errs = validateCampaign({ ...base, media_type: "video", image_path: null, video_path: null }, "2029-12-01");
    expect(errs).toContain("Choose a video from AI Video Studio for the ad.");
    expect(errs).not.toContain("Add an image for the ad.");
    expect(validateCampaign({ ...base, media_type: "video", image_path: null, video_path: "ws/clip.mp4" }, "2029-12-01")).toEqual([]);
  });
  it("only accepts videos from the workspace's own studio folder", () => {
    expect(isWorkspaceVideoPath("ws-1/promo_1.mp4", "ws-1")).toBe(true);
    expect(isWorkspaceVideoPath("ws-2/promo_1.mp4", "ws-1")).toBe(false);
    expect(isWorkspaceVideoPath("ws-1/../ws-2/a.mp4", "ws-1")).toBe(false);
    expect(isWorkspaceVideoPath("ws-1/.lock.json", "ws-1")).toBe(false);
  });
  it("reads up to three AI options and trims them to ad lengths", () => {
    const long = "H".repeat(80);
    const reply = "```json\n" + JSON.stringify([
      { angle: "Outcome", headline: long, primary_text: "Make videos fast.", description: "Live class" },
      { angle: "Empty", headline: "", primary_text: "no headline" },
      { headline: "B", primary_text: "b" }, { headline: "C", primary_text: "c" }, { headline: "D", primary_text: "d" },
    ]) + "\n```";
    const v = parseAdCopyVariants(reply);
    expect(v).toHaveLength(3);
    expect(v[0]!.headline).toHaveLength(40);
    expect(v.map((x) => x.headline)).toEqual(["H".repeat(40), "B", "C"]);
  });
  it("returns nothing for a reply that isn't JSON", () => {
    expect(parseAdCopyVariants("Sorry, I can't help with that.")).toEqual([]);
  });
});
