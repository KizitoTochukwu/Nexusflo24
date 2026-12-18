/** Shared, deterministic generation choices; never trust model-selected styles or destinations. */
export const SECTION_OPTIONS = ['benefits', 'process', 'offer', 'faq'] as const;
export type LandingPreferences = {
  primary: string; accent: string; background: string;
  layout: 'split' | 'centered'; tone: 'professional' | 'friendly' | 'bold';
  objective: 'lead_capture' | 'webinar' | 'product_sale' | 'booking';
  conversion: 'form' | 'external'; destination: string; cta: string;
  sections: string[]; fields: string[];
};
export const DEFAULT_PREFERENCES: LandingPreferences = {
  primary: '#0B1F3B', accent: '#C9A227', background: '#FFFFFF', layout: 'split', tone: 'professional',
  objective: 'lead_capture', conversion: 'form', destination: '', cta: '',
  sections: [...SECTION_OPTIONS], fields: ['firstName', 'lastName', 'email'],
};
export function parsePreferences(input: unknown): LandingPreferences {
  if (input === undefined) return { ...DEFAULT_PREFERENCES };
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid page preferences.');
  const p = { ...DEFAULT_PREFERENCES, ...input } as LandingPreferences;
  for (const key of ['primary', 'accent', 'background'] as const) {
    if (typeof p[key] !== 'string' || !/^#[0-9a-f]{6}$/i.test(p[key])) throw new Error('Choose valid six-digit hex colours.');
  }
  for (const [key, values] of Object.entries({ layout: ['split', 'centered'], tone: ['professional', 'friendly', 'bold'], objective: ['lead_capture', 'webinar', 'product_sale', 'booking'], conversion: ['form', 'external'] })) {
    if (!values.includes((p as unknown as Record<string, string>)[key]!)) throw new Error(`Invalid ${key} preference.`);
  }
  if (!Array.isArray(p.sections) || p.sections.some(s => !SECTION_OPTIONS.includes(s as typeof SECTION_OPTIONS[number])) || p.sections.length > 4) throw new Error('Choose supported page sections.');
  if (!Array.isArray(p.fields) || !p.fields.includes('email') || p.fields.some(f => !['firstName', 'lastName', 'email', 'phone'].includes(f)) || p.fields.length > 4) throw new Error('Choose valid form fields; email is required.');
  if (typeof p.cta !== 'string' || p.cta.length > 80 || typeof p.destination !== 'string' || p.destination.length > 2048) throw new Error('Keep button text under 80 characters and provide a valid destination.');
  p.cta = p.cta.trim(); p.destination = p.destination.trim();
  if (p.conversion === 'external') {
    try { const u = new URL(p.destination); if (u.protocol !== 'https:' || u.username || u.password) throw new Error(); }
    catch { throw new Error('Provide a full HTTPS booking, checkout or website link.'); }
  }
  return { ...p, sections: [...new Set(p.sections)], fields: [...new Set(p.fields)] };
}
export function contrastText(hex: string): string {
  const rgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  return rgb[0]! * .2126 + rgb[1]! * .7152 + rgb[2]! * .0722 > .179 ? '#000000' : '#FFFFFF';
}
