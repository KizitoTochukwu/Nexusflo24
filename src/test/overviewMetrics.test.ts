import { describe, expect, it } from "vitest";
import { bucketLeadsByDay, leadsChartStart, percentOf } from "@/lib/dashboard/overviewMetrics";

describe("overview metrics", () => {
  it("shows no rate until a message has been delivered", () => {
    expect(percentOf(0, 0)).toBeNull();
    expect(percentOf(1, 4)).toBe("25.0");
    expect(percentOf(1, 3)).toBe("33.3");
  });

  it("counts leads into the last 7 days, oldest first, ignoring older ones", () => {
    const now = new Date(2026, 11, 21, 15, 0, 0);
    const at = (daysAgo: number, hour: number) =>
      new Date(2026, 11, 21 - daysAgo, hour, 0, 0).toISOString();
    const chart = bucketLeadsByDay([at(0, 9), at(0, 14), at(6, 0), at(7, 23), at(3, 12)], now);
    expect(chart.map((d) => d.leads)).toEqual([1, 0, 0, 1, 0, 0, 2]);
    expect(chart).toHaveLength(7);
    expect(leadsChartStart(now).getTime()).toBe(new Date(2026, 11, 15, 0, 0, 0).getTime());
  });
});
