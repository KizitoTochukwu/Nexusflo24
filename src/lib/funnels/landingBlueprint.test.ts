import { describe, expect, it } from 'vitest';
import { assembleLanding, type LandingCopy } from '../../../supabase/functions/generate-funnel/landingBlueprint';
import { normalizeBlocks } from './normalizeBlocks';

export const sampleCopy: LandingCopy = {
  name: 'Salon Growth Workshop', description: 'Practical marketing for salon owners', objective: 'webinar',
  eyebrow: 'FOR SALON OWNERS', headline: 'Make your next salon promotion easier', intro: 'Explore practical tools to plan your client follow-up.', cta: 'Request workshop details',
  benefitsTitle: 'Put useful ideas into practice', benefits: [{ title: 'Plan', description: 'Structure your promotions.' }, { title: 'Write', description: 'Prepare clearer messages.' }, { title: 'Follow up', description: 'Keep your clients informed.' }],
  processTitle: 'How it works', process: [{ title: 'Request details', description: 'Share your email.' }, { title: 'Review the offer', description: 'Decide if it fits.' }, { title: 'Get started', description: 'Ask about next steps.' }],
  offerTitle: 'A practical workshop', offerBody: 'Bring your marketing questions.', inclusions: ['Promotion planning', 'Copy examples', 'Follow-up ideas'],
  faq: [{ q: 'Who is it for?', a: 'Salon owners.' }, { q: 'What is included?', a: 'Practical examples.' }, { q: 'How do I enquire?', a: 'Use the form.' }, { q: 'Need experience?', a: 'Bring your questions.' }],
  finalTitle: 'Take the next step', finalBody: 'Request the workshop details.', thankyouTitle: 'Thank you for your enquiry', thankyouBody: 'Your details have been received.',
};
describe('Professional landing page assembly', () => {
  it('creates a complete editable page instead of disconnected text blocks', () => {
    const funnel = assembleLanding(sampleCopy);
    const blocks = normalizeBlocks(funnel.steps[0]!.page_content.blocks);
    expect(blocks).toHaveLength(6);
    expect(blocks.every(b => b.type === 'section')).toBe(true);
    expect(blocks[0]!.children?.[0]!.type).toBe('columns2');
    expect(blocks[1]!.children?.find(b => b.type === 'cards')?.props["items"]).toHaveLength(3);
    expect(funnel.steps.map(s => s.step_type)).toEqual(['landing', 'thankyou']);
  });
  it('links every landing CTA to the actual enquiry form', () => {
    const landing = assembleLanding(sampleCopy).steps[0]!.page_content.blocks;
    const flatten = (blocks: typeof landing): typeof landing => blocks.flatMap(b => [b, ...flatten(b.children || [])]);
    const all = flatten(landing);
    expect(all.filter(b => b.type === 'button').map(b => b.props["link"])).toEqual(['#funnel-optin', '#funnel-optin']);
    expect(all.find(b => b.props["anchorId"] === 'funnel-optin')?.children?.some(b => b.type === 'form')).toBe(true);
  });
  it('does not insert default testimonials, prices or countdown scarcity', () => {
    const serialized = JSON.stringify(assembleLanding(sampleCopy));
    expect(serialized).not.toContain('testimonials');
    expect(serialized).not.toContain('countdown');
    expect(serialized).not.toContain('$49');
    expect(serialized).not.toContain('Get Started');
  });
});