import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3';
import { streamResponse, GatewayError } from 'npm:@lovable.dev/ai-gateway@0.2.1';
import type {} from '../_shared/ai-gateway/models.d.ts';
import { parsePreferences } from './preferences.ts';
import { assembleLanding, FUNNEL_PROMPT } from './landingBlueprint.ts';

const sentence = z.string().trim().min(1).max(1200);
const item = z.object({ title: sentence, description: sentence });
const Copy = z.object({
  name: sentence, description: sentence, objective: z.enum(['lead_capture', 'webinar', 'product_sale', 'upsell', 'booking']),
  eyebrow: sentence, headline: sentence, intro: sentence, cta: sentence,
  benefitsTitle: sentence, benefits: z.array(item).length(3), processTitle: sentence, process: z.array(item).length(3),
  offerTitle: sentence, offerBody: sentence, inclusions: z.array(sentence).min(3).max(5),
  faq: z.array(z.object({ q: sentence, a: sentence })).length(4),
  finalTitle: sentence, finalBody: sentence, thankyouTitle: sentence, thankyouBody: sentence,
});
const str = { type: 'string' };
const object = (properties: Record<string, unknown>) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const array = (items: unknown) => ({ type: 'array', items });
const schema = object({
  name: str, description: str, objective: { type: 'string', enum: ['lead_capture', 'webinar', 'product_sale', 'upsell', 'booking'] },
  eyebrow: str, headline: str, intro: str, cta: str, benefitsTitle: str, benefits: array(object({ title: str, description: str })),
  processTitle: str, process: array(object({ title: str, description: str })), offerTitle: str, offerBody: str, inclusions: array(str),
  faq: array(object({ q: str, a: str })), finalTitle: str, finalBody: str, thankyouTitle: str, thankyouBody: str,
});
const Body = z.object({ prompt: z.string().trim().min(10).max(8000), workspace_id: z.string().uuid(), preferences: z.unknown().optional() });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405);
  try {
    const token = req.headers.get('Authorization')?.replace(/^Bearer /, '');
    if (!token) return json({ error: 'Please sign in to generate a funnel.' }, 401);
    const client = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: `Bearer ${token}` } } });
    const { data, error } = await client.auth.getClaims(token);
    if (error || !data?.claims?.sub) return json({ error: 'Please sign in again.' }, 401);
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: 'Provide a workspace and a description of at least 10 characters.' }, 400);
    const { data: workspace, error: workspaceError } = await client.from('workspaces').select('id').eq('id', parsed.data.workspace_id).maybeSingle();
    if (workspaceError || !workspace) return json({ error: 'You do not have access to this workspace.' }, 403);
    let preferences;
    try { preferences = parsePreferences(parsed.data.preferences); } catch (e) { return json({ error: e.message }, 400); }
    const stream = await streamResponse({ model: 'openai/gpt-6-astra', reasoning: { effort: 'low' }, instructions: FUNNEL_PROMPT,
      input: [{ role: 'user', content: `Generate the landing page JSON for this brief:\n${parsed.data.prompt}\nExplicit user choices (override inferred goals): ${JSON.stringify(preferences)}. Match the tone and objective. If conversion is external, invite the visitor to continue to the supplied destination; do not claim a purchase or booking is completed.` }],
      text: { format: { type: 'json_schema', name: 'landing_page_copy', strict: true, schema } },
    });
    let output = '';
    let completed = false;
    for await (const event of stream) {
      if (event.type === 'response.output_text.delta') output += event.delta;
      if (event.type === 'response.completed') completed = true;
      if (event.type === 'response.refusal.done' || event.type === 'response.failed' || event.type === 'response.incomplete') throw new Error('Generation did not complete. Please review your brief.');
    }
    if (!completed) throw new Error('Generation did not complete. Your brief has been preserved.');
    const copy = Copy.safeParse(JSON.parse(output));
    if (!copy.success) throw new Error('AI returned incomplete page content. Please try again with a clearer brief.');
    return json({ funnel: assembleLanding(copy.data, parsed.data.preferences === undefined ? undefined : preferences) });
  } catch (error) {
    if (error instanceof GatewayError) {
      console.error('generate-funnel gateway failure', error.code, error.ids);
      const status = [402, 403, 429].includes(error.httpStatus ?? 0) ? error.httpStatus! : 500;
      return json({ error: status === 402 ? 'AI credits are exhausted. Please add credits.' : status === 403 ? 'AI generation is unavailable under the workspace settings.' : status === 429 ? 'AI is busy. Please try again shortly.' : 'Generation could not finish. Your brief is preserved; please try again later.' }, status);
    }
    console.error('generate-funnel failure', error instanceof Error ? error.message : 'Unknown error');
    return json({ error: error instanceof Error ? error.message : 'Unable to generate your page.' }, 500);
  }
});
