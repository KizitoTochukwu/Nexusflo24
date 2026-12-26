// The app address used for links handed to outside services (payment return
// pages, sign-in return pages). The browser's Origin header is only honoured
// when it is one of this platform's own addresses; anything else falls back to
// the primary site, so a request can never choose where a customer lands.
const PRIMARY_ORIGIN = "https://nexusflo24.com";

const EXACT_ORIGINS = new Set([
  PRIMARY_ORIGIN,
  "https://www.nexusflo24.com",
  "https://app.nexusflo24.com",
  "https://nexusflo24.lovable.app",
]);

const PROJECT_ID = "83abe329-97fa-4834-9de4-67adac397517";
const PROJECT_PREVIEW = new RegExp(
  `^https://(id-preview--|preview--)?${PROJECT_ID}(-[a-z0-9-]+)?\\.(lovable\\.app|lovableproject\\.com|sandbox\\.lovable\\.dev)$`,
);

export function isAppOrigin(origin: string | null | undefined): boolean {
  if (!origin) return false;
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch (_e) {
    return false;
  }
  const clean = parsed.origin;
  if (clean !== origin.replace(/\/+$/, "")) return false;
  if (EXACT_ORIGINS.has(clean)) return true;
  if (PROJECT_PREVIEW.test(clean)) return true;
  const extra = (Deno.env.get("APP_EXTRA_ORIGINS") || "").split(",").map((s) => s.trim()).filter(Boolean);
  return extra.includes(clean);
}

/** A trusted app origin for building return links. */
export function appOrigin(req: Request, candidate?: string | null): string {
  const origin = (candidate ?? req.headers.get("origin") ?? "").trim();
  return isAppOrigin(origin) ? new URL(origin).origin : PRIMARY_ORIGIN;
}
