import { describe, expect, it } from "vitest";
import { csvEscape } from "@/lib/crm/csv";

describe("csv export cells", () => {
  it("stops formula-leading text from running in a spreadsheet", () => {
    expect(csvEscape("=HYPERLINK(\"http://x\")")).toBe("\"'=HYPERLINK(\"\"http://x\"\")\"");
    expect(csvEscape("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(csvEscape("+cmd|' /C calc'!A0")).toBe("'+cmd|' /C calc'!A0");
    expect(csvEscape("-2+3+cmd")).toBe("'-2+3+cmd");
  });

  it("leaves ordinary values, numbers and phone numbers unchanged", () => {
    expect(csvEscape("Acme Ltd")).toBe("Acme Ltd");
    expect(csvEscape("+44 7517 327597")).toBe("+44 7517 327597");
    expect(csvEscape(-12.5)).toBe("-12.5");
    expect(csvEscape(null)).toBe("");
    expect(csvEscape("a,b")).toBe("\"a,b\"");
  });
});
