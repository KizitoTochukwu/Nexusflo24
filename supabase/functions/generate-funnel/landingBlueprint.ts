import { parsePreferences, contrastText, type LandingPreferences } from './preferences.ts';
/** Model writes content; this assembler owns the renderer-compatible layout. */
export interface LandingCopy {
  name: string; description: string; objective: string;
  eyebrow: string; headline: string; intro: string; cta: string;
  benefitsTitle: string; benefits: { title: string; description: string }[];
  processTitle: string; process: { title: string; description: string }[];
  offerTitle: string; offerBody: string; inclusions: string[];
  faq: { q: string; a: string }[];
  finalTitle: string; finalBody: string; thankyouTitle: string; thankyouBody: string;
}
interface PageBlock { id: string; type: string; props: Record<string, unknown>; children?: PageBlock[] }
export function assembleLanding(copy: LandingCopy, choices?: LandingPreferences) {
  const prefs = parsePreferences(choices);
  const primaryText = contrastText(prefs.primary);
  const bodyText = contrastText(prefs.background);
  let serial = 0;
  const block = (type: string, props: Record<string, unknown>, children?: PageBlock[]): PageBlock => ({ id: `generated-${++serial}`, type, props, ...(children ? { children } : {}) });
  const text = (value: string, light = false) => block('text', { text: value, align: prefs.layout === 'centered' ? 'center' : 'left', fontSize: '18px', lineHeight: '1.7', color: light ? primaryText : bodyText });
  const heading = (value: string, level = 'h2', light = false) => block('heading', { text: value, level, align: prefs.layout === 'centered' ? 'center' : 'left', fontSize: level === 'h1' ? 'clamp(32px, 4.5vw, 60px)' : 'clamp(26px, 3vw, 38px)', lineHeight: '1.15', color: light ? primaryText : bodyText, maxWidth: '760px' });
  const spacer = () => block('spacer', { height: '24px' });
  const cta = () => block('button', { text: prefs.cta || copy.cta, link: prefs.conversion === 'external' ? prefs.destination : '#funnel-optin', backgroundColor: prefs.accent, textColor: contrastText(prefs.accent), align: prefs.layout === 'centered' ? 'center' : 'left', borderRadius: '12px', paddingX: '28', paddingY: '16', size: 'lg' });
  const section = (children: PageBlock[], backgroundColor = prefs.background, extra: Record<string, unknown> = {}) => block('section', { backgroundColor, backgroundType: 'solid', paddingTop: '64', paddingBottom: '64', paddingLeft: '24', paddingRight: '24', maxWidth: '1120px', ...extra }, children);
  const cards = (items: { title: string; description: string }[], numbered = false) => block('cards', { columns: 3, cardBg: prefs.background, titleColor: bodyText, textColor: bodyText, iconBg: prefs.accent, iconColor: contrastText(prefs.accent), cardBorderRadius: '16px', items: items.map((item, i) => ({ ...item, icon: numbered ? String(i + 1) : ['Target', 'Sparkles', 'CheckCircle'][i % 3] })) });
  const summary = section([heading(copy.offerTitle, 'h3'), spacer(), ...copy.inclusions.flatMap(item => [text(`✓ ${item}`), block('spacer', { height: '12px' })])], prefs.background, { paddingTop: '32', paddingBottom: '32', paddingLeft: '28', paddingRight: '28', borderRadius: '20' });
  const heroCopy = section([block('text', { text: copy.eyebrow, color: primaryText, fontSize: '14px', fontWeight: 'bold', align: 'left' }), spacer(), heading(copy.headline, 'h1', true), spacer(), text(copy.intro, true), spacer(), cta()], prefs.primary, { paddingTop: '0', paddingBottom: '0', paddingLeft: '0', paddingRight: '0' });
  const form = block('form', { fields: prefs.fields, buttonText: prefs.cta || copy.cta, buttonColor: prefs.primary, buttonTextColor: primaryText, redirectNext: true });
  const landing = [
    section(prefs.layout === 'split' ? [block('columns2', { columnWidths: '60/40', gap: '40px', verticalAlign: 'center', stackOnMobile: true }, [heroCopy, summary])] : [heroCopy], prefs.primary, { paddingTop: '80', paddingBottom: '80' }),
    ...(prefs.sections.includes('benefits') ? [section([heading(copy.benefitsTitle), spacer(), cards(copy.benefits)])] : []),
    ...(prefs.sections.includes('process') ? [section([heading(copy.processTitle), spacer(), cards(copy.process, true)])] : []),
    ...(prefs.sections.includes('offer') ? [section([heading(copy.offerTitle), spacer(), text(copy.offerBody), spacer(), ...copy.inclusions.map(item => text(`✓ ${item}`)), spacer(), cta()])] : []),
    ...(prefs.sections.includes('faq') ? [section([heading('Questions before you get started?'), spacer(), block('faq', { items: copy.faq, textColor: bodyText })])] : []),
    section([heading(copy.finalTitle), spacer(), text(copy.finalBody), spacer(), prefs.conversion === 'form' ? form : cta()], prefs.background, { anchorId: 'funnel-optin' }),
  ];
  return { name: copy.name, description: copy.description, objective: choices ? prefs.objective : copy.objective, steps: [
    { step_type: 'landing', page_content: { blocks: landing } },
    ...(prefs.conversion === 'form' ? [{ step_type: 'thankyou', page_content: { blocks: [section([heading(copy.thankyouTitle, 'h1'), spacer(), text(copy.thankyouBody)])] } }] : []),
  ] };
}
export const FUNNEL_PROMPT = `You are a senior conversion copywriter. Create a complete professional landing-page content blueprint in JSON using the requested schema. The app will assemble the design, not you.
Use the user's offer, audience, objections, desired action and supplied facts. Write a specific outcome-led headline, concise intro, action-oriented CTA, three distinct practical benefits, three process steps, clear inclusions, four useful FAQs, final registration copy and honest thank-you instructions. Use plain text only, no HTML or markdown.
Do not invent prices, discounts, dates, durations, credentials, client counts, guarantees, testimonials, scarcity, replay availability, automatic delivery or payment/booking integrations. If a fact is unspecified omit it; do not use placeholders. Never claim a booking, purchase or payment is complete: the built-in form captures enquiries only. For sales/booking goals the CTA should request details, an enquiry or a consultation unless the user has supplied an actual destination. Do not promise results as guaranteed. The thank-you page confirms receipt only and describes no unconfigured follow-up.
Keep copy concise and specific, not hype. Return JSON only.`;
