/** Display-only estimate: never present this as provider-reported progress. */
export function estimatedVideoProgress(elapsedMs: number): number {
  return Math.min(90, Math.round(10 + 80 * Math.max(0, elapsedMs) / 240_000));
}

export function canGenerateVideo(image: string | null, mode: "promo" | "animate", name: string, description: string): boolean {
  return Boolean(image) && (mode === "animate" || (name.trim().length > 0 && description.trim().length >= 5));
}