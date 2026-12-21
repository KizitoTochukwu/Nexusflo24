import { startOfDay, subDays, format } from "date-fns";

/** Share of delivered messages, as the one-decimal percentage the overview cards show. */
export function percentOf(part: number, total: number): string | null {
  if (total <= 0) return null;
  return ((part / total) * 100).toFixed(1);
}

/** Start of the 7-day window the leads chart covers (today and the six days before it). */
export function leadsChartStart(now: Date): Date {
  return startOfDay(subDays(now, 6));
}

/** Leads per day for the last 7 days, oldest first, from each lead's creation time. */
export function bucketLeadsByDay(createdAt: string[], now: Date): { day: string; leads: number }[] {
  const buckets: { day: string; leads: number }[] = [];
  for (let i = 6; i >= 0; i--) {
    const dayStart = startOfDay(subDays(now, i)).getTime();
    const dayEnd = startOfDay(subDays(now, i - 1)).getTime();
    const leads = createdAt.filter((value) => {
      const time = new Date(value).getTime();
      return time >= dayStart && time < dayEnd;
    }).length;
    buckets.push({ day: format(dayStart, "EEE"), leads });
  }
  return buckets;
}
