import { describe, expect, it } from "vitest";
import { configurationExtras, DEFAULT_CONFIG_SCHEMA } from "../../supabase/functions/_shared/storePricing";
import { DEFAULT_CONFIG_SCHEMA as CLIENT_SCHEMA } from "@/lib/store/constants";

describe("Automation Store checkout pricing", () => {
  it("adds nothing when the customer picked no priced options", () => {
    expect(configurationExtras(DEFAULT_CONFIG_SCHEMA, {})).toBe(0);
    expect(configurationExtras(DEFAULT_CONFIG_SCHEMA, { systems: "1 – 2", accounts_ready: "Yes" })).toBe(0);
  });

  it("charges the catalogue amount for priced answers", () => {
    expect(configurationExtras(DEFAULT_CONFIG_SCHEMA, { systems: "5 or more" })).toBe(15000);
    expect(configurationExtras(DEFAULT_CONFIG_SCHEMA, { volume: "2,000+", accounts_ready: "No" })).toBe(20000);
  });

  it("charges for each communication channel beyond the one included", () => {
    expect(configurationExtras(DEFAULT_CONFIG_SCHEMA, { channels: ["Email"] })).toBe(0);
    expect(configurationExtras(DEFAULT_CONFIG_SCHEMA, { channels: ["Email", "SMS", "WhatsApp"] })).toBe(10000);
    // Repeating a channel does not add a charge.
    expect(configurationExtras(DEFAULT_CONFIG_SCHEMA, { channels: ["Email", "Email", "SMS"] })).toBe(5000);
  });

  it("ignores answers that are not real options", () => {
    expect(configurationExtras(DEFAULT_CONFIG_SCHEMA, { systems: "free please", volume: 12 })).toBe(0);
  });

  it("matches what the configurator shows the customer", () => {
    const answers = { channels: ["Email", "SMS"], systems: "3 – 4", volume: "500 – 2,000", accounts_ready: "No" };
    expect(configurationExtras(CLIENT_SCHEMA as unknown[] as never[], answers))
      .toBe(configurationExtras(DEFAULT_CONFIG_SCHEMA, answers));
    expect(configurationExtras(DEFAULT_CONFIG_SCHEMA, answers)).toBe(5000 + 7500 + 5000 + 7500);
  });
});
