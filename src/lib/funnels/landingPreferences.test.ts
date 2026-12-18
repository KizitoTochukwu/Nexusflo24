import { describe, expect, it } from 'vitest';
import { parsePreferences, DEFAULT_PREFERENCES, contrastText } from '../../../supabase/functions/generate-funnel/preferences';
import { assembleLanding } from '../../../supabase/functions/generate-funnel/landingBlueprint';
import { sampleCopy } from './landingBlueprint.test';
const flatten = (blocks: any[]): any[] => blocks.flatMap(b => [b, ...flatten(b.children || [])]);
describe('User-controlled AI page preferences', () => {
  it('enforces chosen primary, button and background colours', () => {
    const p = {...DEFAULT_PREFERENCES, primary: '#173F35', accent: '#E9C46A', background: '#FFFCF5'};
    const all = flatten(assembleLanding(sampleCopy,p).steps[0]!.page_content.blocks);
    expect(all[0].props.backgroundColor).toBe(p.primary);
    expect(all.filter(b => b.type === 'button').every(b => b.props.backgroundColor === p.accent)).toBe(true);
    expect(all.find(b => b.type === 'cards').props.cardBg).toBe(p.background);
  });
  it('omits deselected sections while retaining the opening and conversion form', () => {
    const blocks = assembleLanding(sampleCopy,{...DEFAULT_PREFERENCES, sections: []}).steps[0]!.page_content.blocks;
    expect(blocks).toHaveLength(2);
    expect(flatten(blocks).some(b => b.type === 'faq' || b.type === 'cards')).toBe(false);
    expect(flatten(blocks).some(b => b.type === 'form')).toBe(true);
  });
  it('uses external destination on every CTA and removes form and thank-you step', () => {
    const f = assembleLanding(sampleCopy,{...DEFAULT_PREFERENCES, conversion:'external', destination:'https://example.com/checkout', cta:'Buy my course', objective:'product_sale'});
    const all = flatten(f.steps[0]!.page_content.blocks);
    expect(f.steps).toHaveLength(1); expect(f.objective).toBe('product_sale');
    expect(all.some(b => b.type === 'form')).toBe(false);
    expect(all.filter(b => b.type === 'button').map(b => [b.props.link,b.props.text])).toEqual(Array(3).fill(['https://example.com/checkout','Buy my course']));
  });
  it('preserves chosen form fields and actual form anchor', () => {
    const all = flatten(assembleLanding(sampleCopy,{...DEFAULT_PREFERENCES, fields:['email','phone'], cta:'Send details'}).steps[0]!.page_content.blocks);
    expect(all.find(b => b.type === 'form').props.fields).toEqual(['email','phone']);
    expect(all.find(b => b.type === 'form').props.buttonText).toBe('Send details');
    expect(all.find(b => b.props.anchorId === 'funnel-optin')).toBeTruthy();
  });
  it('honours centered opening without a split container', () => {
    const first = assembleLanding(sampleCopy,{...DEFAULT_PREFERENCES,layout:'centered'}).steps[0]!.page_content.blocks[0];
    expect(flatten([first]).some(b => b.type === 'columns2')).toBe(false);
    expect(flatten([first]).find(b => b.type === 'heading').props.align).toBe('center');
  });
  it.each(['javascript:alert(1)','http://example.com','https://user:pass@example.com','not-a-url'])('rejects unsafe external destination %s', destination => {
    expect(() => parsePreferences({...DEFAULT_PREFERENCES,conversion:'external',destination})).toThrow();
  });
  it('rejects invalid styles, unsupported sections and missing required email', () => {
    expect(() => parsePreferences({...DEFAULT_PREFERENCES,primary:'red; color:black'})).toThrow();
    expect(() => parsePreferences({...DEFAULT_PREFERENCES,sections:['fake']})).toThrow();
    expect(() => parsePreferences({...DEFAULT_PREFERENCES,fields:['phone']})).toThrow();
  });
  it('chooses contrasting text for light and dark colours', () => {
    expect(contrastText('#FFFFFF')).toBe('#000000'); expect(contrastText('#0B1F3B')).toBe('#FFFFFF');
  });
});
