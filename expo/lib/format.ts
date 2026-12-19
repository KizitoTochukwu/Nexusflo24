export function money(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 0 }).format(amount);
  } catch {
    return `${currency} ${Math.round(amount).toLocaleString()}`;
  }
}

const MINUTE = 60_000;

/** "Now", "12 min", "3 h", "Tue", "4 Mar": how long ago, as a message list shows it. */
export function shortAgo(iso: string, now = Date.now()): string {
  const then = new Date(iso);
  const diff = now - then.getTime();
  if (diff < MINUTE) return "Now";
  if (diff < 60 * MINUTE) return `${Math.floor(diff / MINUTE)} min`;
  if (diff < 24 * 60 * MINUTE) return `${Math.floor(diff / (60 * MINUTE))} h`;
  if (diff < 7 * 24 * 60 * MINUTE) return then.toLocaleDateString(undefined, { weekday: "short" });
  return then.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

export function dayAndTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

export function startOfToday(): string {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((p) => p.charAt(0).toUpperCase()).join("") || "?";
}

export function titleCase(text: string): string {
  return text.replace(/[_-]+/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

/** Reads an amount the way people type it: "1,250", "1 250.50", "£400". */
export function parseAmount(text: string): number | null {
  const cleaned = text.replace(/[^\d.,]/g, "").replace(/,(?=\d{3}(\D|$))/g, "").replace(",", ".");
  if (!cleaned) return 0;
  const value = Number(cleaned);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

