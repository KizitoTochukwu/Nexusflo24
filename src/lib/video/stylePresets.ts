/** One-click cinematic cues added to (or removed from) the video description. */
export const STYLE_PRESETS = [
  { id: "orbit", label: "Slow orbit", cue: "Slow cinematic 360° orbit around the product with shallow depth of field." },
  { id: "push", label: "Push-in", cue: "Slow luxury push-in revealing fine product details and textures." },
  { id: "studio", label: "Studio glow", cue: "Soft studio lighting, subtle glass reflections on a premium pedestal." },
  { id: "particles", label: "Floating particles", cue: "Gentle floating light particles and warm light streaks." },
  { id: "energy", label: "High-energy reveal", cue: "Quick punchy camera pan with vibrant modern contrast." },
  { id: "organic", label: "Organic & minimal", cue: "Clean natural daylight, soft shadows and botanical accents." },
] as const;

export const DESCRIPTION_MAX = 1000;

export function hasPreset(description: string, cue: string): boolean {
  return description.includes(cue);
}

/** Adds the cue to the end of the description, or removes it when already present. Never exceeds the max length. */
export function togglePreset(description: string, cue: string): string {
  if (hasPreset(description, cue)) return description.replace(cue, "").replace(/\s{2,}/g, " ").trim();
  const next = description.trim() ? `${description.trim()} ${cue}` : cue;
  return next.length > DESCRIPTION_MAX ? description : next;
}
