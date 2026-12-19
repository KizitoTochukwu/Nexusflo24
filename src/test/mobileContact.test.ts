import { describe, expect, it } from "vitest";

import { band, toMobileContact } from "@/lib/api-schemas/mobile-contact";

describe("phone contact scoring", () => {
  it("uses the CRM's bands: hot from 60, warm from 30, cold below", () => {
    expect(band(60)).toBe("hot");
    expect(band(59)).toBe("warm");
    expect(band(30)).toBe("warm");
    expect(band(29)).toBe("cold");
  });

  it("treats a contact with no score as cold and names it by what is known", () => {
    const c = toMobileContact({ id: "x", full_name: null, first_name: null, last_name: null, email: "a@b.co", phone: null, company_name: null, score: null, last_activity_at: null });
    expect(c.temperature).toBe("cold");
    expect(c.name).toBe("a@b.co");
  });
});
