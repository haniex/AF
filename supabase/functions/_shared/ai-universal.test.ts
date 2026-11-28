// Deno unit tests of Phase 4.2: catalog normalisation, reasoning mapping, manual model selection, web search helpers,
// specialist output validation. Run: deno test supabase/functions/_shared/
import { assertEquals } from 'jsr:@std/assert@1';
import { fromOpenRouter, fromGemini, fromOpenAICompatible, reasoningFor, reasoningRejected } from './ai-catalog.ts';
import { planRoute, type ProviderCfg, type Plan, type UserCfg, type Routing } from './ai-router.ts';
import { needsSearch, planQueries, safePublicUrl, sourcesPrompt } from './web-search.ts';
import { extractJson, validateSpec, specialistPrompt } from './ai-specialists.ts';

Deno.test('catalog: OpenRouter metadata, free detection, capabilities', () => {
  const free = fromOpenRouter({ id: 'meta-llama/llama-3.3-70b-instruct:free', name: 'Llama 3.3 70B (free)', context_length: 131072, architecture: { input_modalities: ['text'], output_modalities: ['text'] }, pricing: { prompt: '0', completion: '0' }, supported_parameters: ['tools', 'max_tokens'] })!;
  assertEquals([free.cost_class, free.tools, free.vision, free.reasoning, free.context_length], ['free', true, false, false, 131072]);
  const paid = fromOpenRouter({ id: 'openai/gpt-5', pricing: { prompt: '0.00000125', completion: '0.00001' }, architecture: { input_modalities: ['text', 'image', 'file'], output_modalities: ['text'] }, supported_parameters: ['reasoning', 'tools'] })!;
  assertEquals([paid.cost_class, paid.price_in, paid.price_out, paid.vision, paid.files, paid.reasoning, paid.reasoning_params], ['paid', 1.25, 10, true, true, true, ['effort']]);
  const img = fromOpenRouter({ id: 'google/gemini-2.5-flash-image', architecture: { input_modalities: ['text', 'image'], output_modalities: ['image', 'text'] }, pricing: { prompt: '0.0000003', completion: '0.0000025', image: '0.0000003', image_output: '0.00003' } })!;
  assertEquals([img.image_gen, img.price_image], [true, 30]); // per 1M image-output tokens, as OpenRouter bills them
  assertEquals(fromOpenRouter({ id: 'openai/whisper-1' }), null);
});
Deno.test('catalog: Gemini and Groq rows', () => {
  const g = fromGemini({ name: 'models/gemini-2.5-flash', displayName: 'Gemini 2.5 Flash', inputTokenLimit: 1048576, outputTokenLimit: 65536, supportedGenerationMethods: ['generateContent'], thinking: true })!;
  assertEquals([g.model_id, g.reasoning, g.reasoning_params, g.cost_class, g.max_output], ['gemini-2.5-flash', true, ['budget'], 'free_tier', 65536]);
  assertEquals(fromGemini({ name: 'models/text-embedding-004', supportedGenerationMethods: ['embedContent'] }), null);
  const q = fromOpenAICompatible('groq', { id: 'openai/gpt-oss-120b', context_window: 131072 })!;
  assertEquals([q.reasoning, q.reasoning_params, q.cost_class, q.meta.inferred], [true, ['effort'], 'free_tier', true]);
});
Deno.test('reasoning: levels map only to parameters the model supports', () => {
  const or = { provider: 'openrouter', model_id: 'x', reasoning: true, reasoning_params: ['effort'] };
  assertEquals(reasoningFor(or, 'high', 'openai').body, { reasoning: { effort: 'high', exclude: true } });
  assertEquals(reasoningFor({ provider: 'gemini', model_id: 'gemini-2.5-flash', reasoning: true, reasoning_params: ['budget'] }, 'low', 'gemini').body, { thinkingConfig: { thinkingBudget: 0, includeThoughts: false } });
  assertEquals(reasoningFor({ provider: 'gemini', model_id: 'gemini-2.5-pro', reasoning: true, reasoning_params: ['budget'] }, 'low', 'gemini').body, { thinkingConfig: { thinkingBudget: 128, includeThoughts: false } });
  assertEquals(reasoningFor({ provider: 'anthropic', model_id: 'claude-sonnet-4', reasoning: true, reasoning_params: ['budget'] }, 'max', 'anthropic').body, { thinking: { type: 'enabled', budget_tokens: 16000 } });
  assertEquals(reasoningFor({ provider: 'openai', model_id: 'gpt-5', reasoning: true, reasoning_params: ['effort', 'minimal'] }, 'low', 'openai').body, { reasoning_effort: 'minimal' });
  const none = reasoningFor({ provider: 'groq', model_id: 'llama-3.3-70b', reasoning: false, reasoning_params: [] }, 'high', 'openai');
  assertEquals([none.body, none.note], [{}, 'no_reasoning_control']);
  assertEquals(reasoningRejected(400, 'Unsupported parameter: reasoning_effort'), true);
});
const FREE: Plan = { id: 'free', daily_requests: 40, allow_paid: false, allow_byok: true, max_tier: 'complex' };
const AUTO: UserCfg = { routing: 'auto', allow_fallback: true, byok_in_auto: false };
const RT: Routing = { rules: {}, allow_fallback: true, simple_max_chars: 280, complex_min_chars: 1800 };
const groq: ProviderCfg = { id: 'groq', kind: 'openai', enabled: true, paid: false, priority: 10, allow_byok: true, available: true, models: [{ id: 'small' }, { id: 'big' }] };
const orp: ProviderCfg = { id: 'openrouter', kind: 'openai', enabled: true, paid: false, priority: 30, allow_byok: true, available: true, monthly_budget_usd: 0,
  models: [{ id: 'free-m' }, { id: 'paid-m', paid: true, price_in: 1, price_out: 2 }, { id: 'img', image_gen: true }] };
Deno.test('manual selection: used as is or refused with a reason — never replaced', () => {
  const ok = planRoute({ tier: 'medium', needs: {}, providers: [groq, orp], plan: FREE, user: AUTO, routing: RT, forced: { provider: 'groq', model: 'big' } });
  assertEquals(ok.candidates.map((c) => c.model), ['big']);
  const paid = planRoute({ tier: 'medium', needs: {}, providers: [groq, orp], plan: FREE, user: AUTO, routing: RT, forced: { provider: 'openrouter', model: 'paid-m' } });
  assertEquals([paid.candidates.length, paid.blocked[0]], [0, 'openrouter:plan']);
  const gone = planRoute({ tier: 'medium', needs: {}, providers: [groq], plan: FREE, user: AUTO, routing: RT, forced: { provider: 'groq', model: 'removed' } });
  assertEquals(gone.blocked, ['groq:model_unavailable']);
  const vis = planRoute({ tier: 'medium', needs: { vision: true }, providers: [groq], plan: FREE, user: AUTO, routing: RT, forced: { provider: 'groq', model: 'big' } });
  assertEquals(vis.blocked, ['groq:no_vision']);
});
Deno.test('routing: paid models of a mixed provider are skipped without budget; image models only for image tasks', () => {
  const r = planRoute({ tier: 'medium', needs: {}, providers: [orp], plan: { ...FREE, allow_paid: true }, user: AUTO, routing: RT });
  assertEquals(r.candidates.map((c) => c.model), ['free-m']);
  const im = planRoute({ tier: 'simple', needs: { image_gen: true }, providers: [groq, orp], plan: FREE, user: AUTO, routing: RT });
  assertEquals(im.candidates.map((c) => c.model), ['img']);
  const pref = planRoute({ tier: 'medium', needs: {}, providers: [groq, orp], plan: FREE, user: AUTO, routing: RT, prefer: [{ provider: 'openrouter', model: 'free-m' }] });
  assertEquals(pref.candidates[0].model, 'free-m');
});
Deno.test('web search helpers: need detection, queries, SSRF guard, sources block', () => {
  assertEquals(needsSearch('Какой курс доллара сегодня?'), true);
  assertEquals(needsSearch('Напиши стихотворение про осень'), false);
  assertEquals(needsSearch('anything', 'research'), true);
  // Internet is a standing capability, not a per-message opt-in: anything that isn't trivial chatter or pure
  // creative writing defaults to a real lookup, so "посмотри сайт …" / "найди …" are never missed.
  assertEquals(needsSearch('Привет!'), false, 'greeting stays trivial');
  assertEquals(needsSearch('Спасибо!'), false, 'thanks stays trivial');
  assertEquals(needsSearch('Расскажи про тебя'), true, 'default is on, not just keyword-gated');
  assertEquals(needsSearch('глянь сайт https://example.com и скажи что там'), true, 'explicit site request');
  assertEquals(needsSearch('найди информацию про атомные часы'), true, 'explicit find request');
  assertEquals(extractUrls('посмотри https://example.com/path?q=1 и ещё https://two.com.')[0], 'https://example.com/path?q=1');
  assertEquals(extractUrls('посмотри https://two.com.')[0], 'https://two.com', 'trailing dot stripped');
  assertEquals(extractUrls('без ссылок тут'), []);
  assertEquals(planQueries('Расскажи пожалуйста последние новости про SpaceX').length >= 1, true);
  for (const bad of ['http://127.0.0.1/x', 'http://localhost:8080', 'https://10.0.0.5/a', 'http://metadata.google.internal/', 'https://user:pw@example.com', 'file:///etc/passwd', 'https://intranet/x'])
    assertEquals(safePublicUrl(bad), null, bad);
  assertEquals(safePublicUrl('https://example.com/a#b'), 'https://example.com/a');
  const block = sourcesPrompt([{ title: 'A', url: 'https://a.com', snippet: 'x', engine: 'wikipedia' }], 'en', '2026-11-28');
  assertEquals(block.includes('[1] A') && block.includes('URL: https://a.com') && block.includes('2026-11-28'), true);
});
Deno.test('specialists: JSON extraction and validation catch broken output', () => {
  assertEquals(extractJson('Here:\n```json\n{"a":1}\n```'), { a: 1 });
  assertEquals(extractJson('no json'), null);
  const bad = validateSpec('presentation', { slides: [{ title: 'x', layout: 'bullets', bullets: [] }] });
  assertEquals(bad.ok, false);
  const good = validateSpec('presentation', { title: 'T', slides: [1, 2, 3].map((i) => ({ layout: 'bullets', title: 'S' + i, bullets: ['real point ' + i], notes: 'n' })) });
  assertEquals([good.ok, good.spec.slides.length, good.spec.theme.accent], [true, 3, '#D2A57A']);
  const site = validateSpec('website', { files: [{ path: '../index.html', content: '<html><body>Hi</body></html>' }] });
  assertEquals(site.ok, false, 'path traversal is cleaned and index.html must exist at the root');
  const sheet = validateSpec('spreadsheet', { sheets: [{ name: 'Data/2026', columns: [{ header: 'A' }, { header: 'B', format: 'currency' }], rows: [['x', 1], ['Total', { f: '=SUM(B2:B2)' }]] }] });
  assertEquals([sheet.ok, sheet.spec.sheets[0].name, sheet.spec.sheets[0].rows[1][1]], [true, 'Data 2026', { f: 'SUM(B2:B2)' }]);
  assertEquals(specialistPrompt('presentation', 'ru').includes('JSON'), true);
});

Deno.test('catalog: OpenRouter real catalog quirks (aliases, batch-only, routers, efforts)', () => {
  assertEquals(fromOpenRouter({ id: 'openai/gpt-x:batch', endpoints: ['/api/v1/batches'], pricing: { prompt: '0', completion: '0' } }), null);
  assertEquals(fromOpenRouter({ id: '~anthropic/claude-latest' }), null);
  const auto = fromOpenRouter({ id: 'openrouter/auto', pricing: { prompt: '-1', completion: '-1' }, supported_parameters: ['reasoning'] });
  assertEquals(auto?.cost_class, 'unknown');
  const m = fromOpenRouter({ id: 'x/y', pricing: { prompt: '0.000001', completion: '0.000002' }, supported_parameters: ['reasoning', 'tools'], reasoning: { supported_efforts: ['none', 'low', 'medium', 'high', 'xhigh'] } });
  assertEquals([m?.cost_class, m?.price_in], ['paid', 1]);
  assertEquals([reasoningFor(m, 'low', 'openai').applied, reasoningFor(m, 'normal', 'openai').applied, reasoningFor(m, 'max', 'openai').applied], ['low', 'low', 'xhigh']);
});

Deno.test('web-search: weather place extraction and Russian case guessing', () => {
  assertEquals(extractPlace('Погода в Москве сегодня?'), 'Москве');
  assertEquals(extractPlace('weather in Tokyo right now'), 'Tokyo');
  assertEquals(extractPlace('привет, как дела'), null);
  assertEquals(placeCandidates('Москве').includes('Москва'), true);
  assertEquals(placeCandidates('Казани').includes('Казань'), true);
  assertEquals(placeCandidates('Tokyo'), ['Tokyo']);
});
