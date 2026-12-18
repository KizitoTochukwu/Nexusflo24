// Per-network posting rules used by the composer and its tests.
export type SocialNetwork = "facebook" | "instagram" | "linkedin";

export const SOCIAL_MEDIA_BUCKET = "social-media";

export const SOCIAL_NETWORKS: { value: SocialNetwork; label: string; short: string; limit: number; needsImage: boolean }[] = [
  { value: "facebook", label: "Facebook Page", short: "Facebook", limit: 63206, needsImage: false },
  { value: "instagram", label: "Instagram", short: "Instagram", limit: 2200, needsImage: true },
  { value: "linkedin", label: "LinkedIn Page", short: "LinkedIn", limit: 3000, needsImage: false },
];

export const INSTAGRAM_MAX_HASHTAGS = 30;

export const SOCIAL_VIDEO_MAX_BYTES = 100 * 1024 * 1024;
export const SOCIAL_IMAGE_MAX_BYTES = 8 * 1024 * 1024;

/** True when a stored media path is a video (decided by file extension). */
export function isVideoPath(path: string) {
  return /\.(mp4|mov)$/i.test(path);
}

export function captionFor(network: SocialNetwork, caption: string, overrides: Partial<Record<SocialNetwork, string>>) {
  const o = overrides[network]?.trim();
  return o ? o : caption.trim();
}

/** Returns human-readable problems; empty when the post is valid for every chosen network. */
export function validateSocialPost(input: {
  caption: string;
  overrides: Partial<Record<SocialNetwork, string>>;
  networks: SocialNetwork[];
  hasImage: boolean;
  scheduledAt: string | null;
  requireSchedule?: boolean | undefined;
  now?: number | undefined;
}): string[] {
  const out: string[] = [];
  if (!input.networks.length) out.push("Choose at least one channel.");
  for (const n of SOCIAL_NETWORKS.filter((x) => input.networks.includes(x.value))) {
    const text = captionFor(n.value, input.caption, input.overrides);
    if (!text) out.push(`Write a caption for ${n.short}.`);
    if (text.length > n.limit) out.push(`${n.short} captions can be at most ${n.limit.toLocaleString()} characters.`);
    if (n.needsImage && !input.hasImage) out.push(`${n.short} needs an image or video.`);
    if (n.value === "instagram" && (text.match(/#[\p{L}\p{N}_]+/gu)?.length ?? 0) > INSTAGRAM_MAX_HASHTAGS) {
      out.push(`Instagram allows up to ${INSTAGRAM_MAX_HASHTAGS} hashtags.`);
    }
  }
  if (input.requireSchedule && !input.scheduledAt) out.push("Pick a publish time.");
  if (input.scheduledAt && new Date(input.scheduledAt).getTime() < (input.now ?? Date.now()) - 60_000) {
    out.push("Pick a time in the future.");
  }
  return out;
}
