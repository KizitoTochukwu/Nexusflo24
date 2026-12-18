// Pure rules for guided paid campaigns. Shared by the ads-campaigns function and the dashboard
// (imported from src/lib/ads/campaignRules.ts), so the browser and server validate identically.

export const CTA_OPTIONS = ["LEARN_MORE", "BOOK_NOW", "SIGN_UP", "GET_OFFER", "CONTACT_US", "SHOP_NOW"] as const;
export type CtaType = typeof CTA_OPTIONS[number];

export type CampaignDraft = {
  name: string;
  ad_account_id: string;
  destination_url: string;
  headline: string;
  primary_text: string;
  description?: string;
  cta: CtaType;
  image_path: string | null;
  /** "video" uses a finished AI Video Studio clip instead of the image. Missing means image. */
  media_type?: "image" | "video";
  /** Path of the chosen clip inside the workspace's AI Video Studio storage: <workspace_id>/<file>.mp4 */
  video_path?: string | null;
  countries: string[];
  age_min: number;
  age_max: number;
  facebook_feed: boolean;
  instagram_feed: boolean;
  budget_type: "daily" | "lifetime";
  budget_amount: number; // major units in the ad account currency
  start_date: string; // yyyy-mm-dd
  end_date: string | null;
};

const ZERO_DECIMAL = new Set(["JPY", "KRW", "CLP", "VND", "ISK", "HUF", "TWD", "COP", "IDR", "PYG", "UGX"]);

/** Meta budgets are sent in the account currency's minor units (pence, kobo, cents). */
export function toMinorUnits(amount: number, currency: string): number {
  const factor = ZERO_DECIMAL.has(currency.toUpperCase()) ? 1 : 100;
  return Math.round(amount * factor);
}

export function slugifyCampaign(name: string): string {
  return name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "campaign";
}

/** Tracking tag unique to one NexusFlo24 campaign, used to match leads back to it. */
export function campaignUtmTag(name: string, campaignId: string): string {
  return `nf-${slugifyCampaign(name)}-${campaignId.replace(/-/g, "").slice(0, 8)}`;
}

/** Adds campaign tracking parameters, keeping any existing query string and hash. */
export function withUtm(url: string, utmCampaign: string): string {
  const u = new URL(url);
  u.searchParams.set("utm_source", "facebook");
  u.searchParams.set("utm_medium", "paid_social");
  u.searchParams.set("utm_campaign", utmCampaign);
  u.searchParams.set("utm_content", "{{ad.id}}");
  // Keep Meta's dynamic placeholder readable instead of percent-encoded.
  return u.toString().replace(encodeURIComponent("{{ad.id}}"), "{{ad.id}}");
}

export function daysBetween(start: string, end: string): number {
  return Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000) + 1;
}

/** Most the campaign can spend under its settings; null when a daily budget has no end date. */
export function maxSpend(d: Pick<CampaignDraft, "budget_type" | "budget_amount" | "start_date" | "end_date">): number | null {
  if (d.budget_type === "lifetime") return d.budget_amount;
  if (!d.end_date) return null;
  return d.budget_amount * Math.max(1, daysBetween(d.start_date, d.end_date));
}

/** Problems that block launch. Drafts may be saved with problems; launches may not. */
export function validateCampaign(d: CampaignDraft, today = new Date().toISOString().slice(0, 10)): string[] {
  const errs: string[] = [];
  if (!d.name.trim()) errs.push("Give the campaign a name.");
  if (!d.ad_account_id) errs.push("Choose the ad account that pays for this campaign.");
  try {
    const u = new URL(d.destination_url);
    if (u.protocol !== "https:") errs.push("The destination page must start with https://.");
  } catch { errs.push("Add the web page people should land on."); }
  if (!d.headline.trim()) errs.push("Add a headline.");
  if (d.headline.length > 255) errs.push("The headline is too long.");
  if (!d.primary_text.trim()) errs.push("Add the main ad text.");
  if (d.media_type === "video") {
    if (!d.video_path) errs.push("Choose a video from AI Video Studio for the ad.");
  } else if (!d.image_path) errs.push("Add an image for the ad.");
  if (!d.countries.length) errs.push("Choose at least one country.");
  if (d.age_min < 18 || d.age_max > 65 || d.age_min > d.age_max) errs.push("Age range must be between 18 and 65+.");
  if (!d.facebook_feed && !d.instagram_feed) errs.push("Choose Facebook, Instagram or both.");
  if (!(d.budget_amount > 0)) errs.push("Set a budget above zero.");
  if (!d.start_date || d.start_date < today) errs.push("The start date can't be in the past.");
  if (d.end_date && d.end_date < d.start_date) errs.push("The end date must be after the start date.");
  if (d.budget_type === "lifetime" && !d.end_date) errs.push("A lifetime budget needs an end date.");
  return errs;
}

/** A budget change needs explicit confirmation when it lets the campaign spend more. */
export function isBudgetIncrease(current: number, next: number): boolean {
  return next > current;
}

/**
 * Cost per enquiry is shown only when spend and enquiries cover the same campaign, the same
 * dates and one currency; otherwise the caller shows "Tracking unavailable".
 */
export function costPerEnquiry(spend: number, enquiries: number, currencies: string[]): number | null {
  if (new Set(currencies).size !== 1) return null;
  if (!(enquiries > 0)) return null;
  return spend / enquiries;
}

/** A video path the workspace may use: its own AI Video Studio folder, one .mp4 file, no traversal. */
export function isWorkspaceVideoPath(path: string, workspaceId: string): boolean {
  const prefix = `${workspaceId}/`;
  if (!path.startsWith(prefix)) return false;
  const file = path.slice(prefix.length);
  return /^[\w-]{1,128}\.mp4$/.test(file);
}

export const AD_COPY_LIMITS = { headline: 40, primary_text: 600, description: 60 } as const;
export type AdCopyVariant = { angle: string; headline: string; primary_text: string; description: string };

/**
 * Reads the ad-copy options Nexus AI returns as a JSON array (optionally inside a ```json fence).
 * Drops options without a headline or main text and trims each field to Meta-friendly lengths.
 */
export function parseAdCopyVariants(text: string): AdCopyVariant[] {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = (fenced ? fenced[1] : text)!.trim();
  const start = raw.indexOf("["), end = raw.lastIndexOf("]");
  if (start < 0 || end <= start) return [];
  let data: unknown;
  try { data = JSON.parse(raw.slice(start, end + 1)); } catch { return []; }
  if (!Array.isArray(data)) return [];
  const clip = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n).trim() : "");
  return data.map((v: any) => ({
    angle: clip(v?.angle, 40),
    headline: clip(v?.headline, AD_COPY_LIMITS.headline),
    primary_text: clip(v?.primary_text, AD_COPY_LIMITS.primary_text),
    description: clip(v?.description, AD_COPY_LIMITS.description),
  })).filter((v) => v.headline && v.primary_text).slice(0, 3);
}
