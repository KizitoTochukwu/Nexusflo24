// Automation Store pricing rules used at checkout. Pure functions so the
// same rules can be tested from the app's test suite.

// Configurator questions used when a product has no schema of its own. Kept in
// step with DEFAULT_CONFIG_SCHEMA in src/lib/store/constants.ts.
export const DEFAULT_CONFIG_SCHEMA = [
  { id: "channels", type: "multi", pricePerExtra: 5000, included: 1 },
  { id: "systems", type: "single", priceBy: { "3 – 4": 7500, "5 or more": 15000 } },
  { id: "volume", type: "single", priceBy: { "500 – 2,000": 5000, "2,000+": 12500 } },
  { id: "accounts_ready", type: "single", priceBy: { No: 7500 } },
];

/** Price added by the customer's configurator answers, from the catalogue's own rules. */
export function configurationExtras(schema: any[], answers: Record<string, unknown>): number {
  let total = 0;
  for (const q of schema) {
    if (!q || typeof q.id !== "string") continue;
    const value = answers[q.id];
    if (!value) continue;
    if (q.type === "single" && typeof value === "string" && q.priceBy && Number(q.priceBy[value]) > 0) {
      total += Number(q.priceBy[value]);
    }
    if (q.type === "multi" && Array.isArray(value) && Number(q.pricePerExtra) > 0) {
      const options: unknown[] = Array.isArray(q.options) ? q.options : [];
      const chosen = new Set(value.filter((v) => typeof v === "string" && (options.length === 0 || options.includes(v))));
      total += Math.max(0, chosen.size - (q.included ?? 1)) * Number(q.pricePerExtra);
    }
  }
  return total;
}
