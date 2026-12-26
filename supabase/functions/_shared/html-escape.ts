// Escapes visitor-supplied text before it is placed inside an HTML email.
export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Masks an email or phone for diagnostic logs: enough to recognise, not to read. */
export function maskContact(value: unknown): string {
  const s = String(value ?? "");
  if (!s) return "(none)";
  if (s.includes("@")) {
    const [, domain] = s.split("@");
    return `***@${domain ?? ""}`;
  }
  const digits = s.replace(/\D/g, "");
  return digits.length > 4 ? `***${digits.slice(-2)}` : "***";
}
