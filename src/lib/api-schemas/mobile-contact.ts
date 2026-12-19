import { z } from "zod/v4";

// The CRM's score bands (src/lib/crm/constants.ts).
export const HOT_SCORE = 60;
export const WARM_SCORE = 30;

export const Temperature = z.enum(["hot", "warm", "cold"]);

export const MobileContact = z.object({
  id: z.uuid(),
  name: z.string(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  company: z.string().nullable(),
  score: z.number(),
  temperature: Temperature,
  lastActivityAt: z.iso.datetime({ offset: true }).nullable(),
});

export const band = (score: number): z.infer<typeof Temperature> =>
  score >= HOT_SCORE ? "hot" : score >= WARM_SCORE ? "warm" : "cold";

export const CONTACT_COLUMNS = "id, full_name, first_name, last_name, email, phone, company_name, score, last_activity_at";

export interface ContactRow {
  id: string;
  full_name: string | null;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  phone: string | null;
  company_name: string | null;
  score: number | null;
  last_activity_at: string | null;
}

export const toMobileContact = (c: ContactRow): z.infer<typeof MobileContact> => ({
  id: c.id,
  name: c.full_name || [c.first_name, c.last_name].filter(Boolean).join(" ") || c.email || c.phone || "Unnamed contact",
  email: c.email,
  phone: c.phone,
  company: c.company_name,
  score: c.score ?? 0,
  temperature: band(c.score ?? 0),
  lastActivityAt: c.last_activity_at ? new Date(c.last_activity_at).toISOString() : null,
});

/** What the phone may type for a contact; blank strings mean "none". */
export const ContactFields = {
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().max(80).optional(),
  email: z.string().trim().max(254).optional(),
  phone: z.string().trim().max(32).optional(),
  company: z.string().trim().max(120).optional(),
};
