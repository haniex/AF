// AF STUDIO Phase 4.2 — model catalog: discovery through the providers' own APIs + normalisation into one
// registry row format (table ai_models). Pure helpers are unit-tested (ai-catalog.test.ts).
//
// What comes from the provider (confirmed): model ids, names, descriptions, context length, max output,
// modalities, OpenRouter pricing and supported parameters, Gemini token limits / thinking flag,
// Ollama capabilities. What the APIs of Groq / OpenAI / Anthropic do not report (vision, reasoning, tools)
// is filled from the small maintained family table below and marked meta.inferred = true.

export type Level = 'low' | 'normal' | 'medium' | 'high' | 'max';
export const LEVELS: Level[] = ['low', 'normal', 'medium', 'high', 'max'];
export interface ModelRow {
  provider: string; model_id: string; display_name: string; description: string;
  input_modalities: string[]; output_modalities: string[]; context_length: number | null; max_output: number | null;
  tools: boolean; vision: boolean; image_gen: boolean; files: boolean; reasoning: boolean; reasoning_params: string[]; streaming: boolean;
  price_in: number | null; price_out: number | null; price_image: number | null;
  cost_class: 'free' | 'free_tier' | 'paid' | 'unknown'; limitations: string; meta: Record<string, unknown>;
}

const SKIP = /whisper|tts|embed|embedding|guard|moderation|transcri|realtime|audio-preview|search-preview|davinci|babbage|text-similarity|aqa|playai|distil-whisper|computer-use/i;
const numOf = (v: unknown) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const per1M = (v: unknown) => { const n = numOf(v); return n == null ? null : Math.round(n * 1e6 * 1e6) / 1e6; };
const base = (provider: string, id: string): ModelRow => ({
  provider, model_id: id, display_name: id, description: '', input_modalities: ['text'], output_modalities: ['text'], context_length: null, max_output: null,
  tools: false, vision: false, image_gen: false, files: false, reasoning: false, reasoning_params: [], streaming: true,
  price_in: null, price_out: null, price_image: null, cost_class: 'unknown', limitations: '', meta: {},
});

/** Family knowledge for providers whose model list has no capabilities (marked as inferred). */
export function inferFamily(provider: string, id: string): Partial<ModelRow> {
  const s = id.toLowerCase(); const out: Partial<ModelRow> = {};
  if (/llama-4|scout|maverick|vision|-vl|llava|gemma-?3|pixtral|gpt-4o|gpt-4\.1|gpt-5|(^|[-/])o[34]\b|claude-(3|sonnet|opus|haiku)|qwen.*vl/.test(s)) out.vision = true;
  if (/gpt-oss|qwen3|qwq|deepseek-r1|(^|[-/])o[134]\b|gpt-5|claude-(3-7|sonnet-4|opus-4|haiku-4)|magistral|thinking|kimi-k2-thinking/.test(s)) out.reasoning = true;
  if (!/gemma-2|llama-?2|mixtral-8x7b|-instruct-v0|guard/.test(s)) out.tools = true;
  if (out.reasoning) {
    if (provider === 'groq') out.reasoning_params = /gpt-oss/.test(s) ? ['effort'] : /qwen3/.test(s) ? ['toggle'] : ['hidden'];
    else if (provider === 'openai') out.reasoning_params = /gpt-5/.test(s) ? ['effort', 'minimal'] : ['effort'];
    else if (provider === 'anthropic') out.reasoning_params = ['budget'];
  }
  if (/image|dall-e|gpt-image|imagen/.test(s)) { out.image_gen = true; out.output_modalities = ['image']; }
  return out;
}

export function fromOpenRouter(m: Record<string, any>): ModelRow | null {
  const id = String(m.id || ''); if (!id || SKIP.test(id) || id.startsWith('~')) return null;          // ~… = moving aliases
  const eps: string[] | undefined = Array.isArray(m.endpoints) ? m.endpoints : undefined;
  if (eps && !eps.includes('/api/v1/chat/completions')) return null;                                  // :batch-only variants
  const r = base('openrouter', id);
  const arch = m.architecture || {}; const pr = m.pricing || {}; const sp: string[] = m.supported_parameters || [];
  const rs = m.reasoning && typeof m.reasoning === 'object' ? m.reasoning : null;
  r.display_name = String(m.name || id).slice(0, 120);
  r.description = String(m.description || '').slice(0, 600);
  r.input_modalities = arch.input_modalities?.length ? arch.input_modalities : ['text'];
  r.output_modalities = arch.output_modalities?.length ? arch.output_modalities : ['text'];
  r.context_length = numOf(m.context_length ?? m.top_provider?.context_length);
  r.max_output = numOf(m.top_provider?.max_completion_tokens);
  r.tools = sp.includes('tools');
  r.vision = r.input_modalities.includes('image');
  r.files = r.input_modalities.includes('file');
  r.image_gen = r.output_modalities.includes('image');
  r.reasoning = sp.includes('reasoning') || sp.includes('include_reasoning') || !!rs;
  r.reasoning_params = sp.includes('reasoning') || sp.includes('reasoning_effort') ? ['effort'] : [];
  if (rs?.supported_efforts?.length) r.meta.efforts = rs.supported_efforts.map(String);
  if (rs?.mandatory) r.meta.reasoning_mandatory = true;
  if (!sp.includes('temperature')) r.meta.no_temperature = true;
  const p = numOf(pr.prompt); const q = numOf(pr.completion);
  const router = (p != null && p < 0) || (q != null && q < 0);                                         // dynamic routers: price decided per call
  r.price_in = router ? null : per1M(pr.prompt); r.price_out = router ? null : per1M(pr.completion);
  r.price_image = numOf(pr.image_output) != null ? Math.round(numOf(pr.image_output)! * 1e6 * 1e6) / 1e6 : null; // per 1M image tokens
  if (numOf(pr.web_search)) r.meta.price_web_search = numOf(pr.web_search);
  if (numOf(pr.request)) r.meta.price_request = numOf(pr.request);
  r.cost_class = router ? 'unknown' : p === 0 && q === 0 && !numOf(pr.request) && !numOf(pr.image_output) ? 'free' : (p ?? 0) + (q ?? 0) > 0 ? 'paid' : 'unknown';
  if (r.cost_class === 'free') r.limitations = 'Free variant: low rate limits set by OpenRouter; prompts may be logged by the provider.';
  if (router) r.limitations = 'Router: the actual model and price are chosen by OpenRouter per request.';
  return r;
}

export function fromGemini(m: Record<string, any>): ModelRow | null {
  const id = String(m.name || '').replace(/^models\//, '');
  const methods: string[] = m.supportedGenerationMethods || [];
  if (!id || SKIP.test(id) || !methods.includes('generateContent') || /embedding|aqa|tts|live|native-audio/.test(id)) return null;
  const r = base('gemini', id);
  r.display_name = String(m.displayName || id).slice(0, 120);
  r.description = String(m.description || '').slice(0, 600);
  r.context_length = numOf(m.inputTokenLimit); r.max_output = numOf(m.outputTokenLimit);
  r.input_modalities = ['text', 'image', 'file']; r.vision = true; r.files = true; r.tools = !/image|gemma/.test(id);
  r.image_gen = /image/.test(id) && !/imagen/.test(id);
  if (r.image_gen) r.output_modalities = ['text', 'image'];
  r.reasoning = m.thinking === true || /2\.5|thinking|gemini-[3-9]/.test(id);
  r.reasoning_params = r.reasoning ? (/gemini-[3-9]/.test(id) ? ['level'] : ['budget']) : [];
  r.cost_class = 'free_tier';
  r.limitations = 'Free tier depends on the Google project of the key (rate and daily limits; billing may apply when enabled).';
  r.meta.web = !/image|gemma/.test(id);
  return r;
}

export function fromOpenAICompatible(provider: string, m: Record<string, any>): ModelRow | null {
  const id = String(m.id || m.name || ''); if (!id || SKIP.test(id)) return null;
  const r = { ...base(provider, id), ...inferFamily(provider, id) } as ModelRow;
  r.display_name = String(m.display_name || m.name || id).slice(0, 120);
  r.context_length = numOf(m.context_window ?? m.context_length ?? m.max_model_len);
  r.max_output = numOf(m.max_completion_tokens ?? m.max_output_tokens);
  if (r.vision) r.input_modalities = ['text', 'image'];
  r.meta.inferred = true; r.meta.owned_by = m.owned_by ?? null;
  if (m.active === false) return null;
  r.cost_class = provider === 'groq' ? 'free_tier' : provider === 'openai' || provider === 'anthropic' ? 'paid' : provider === 'ollama_hosted' ? 'free' : 'unknown';
  if (provider === 'groq') r.limitations = 'Groq free tier: per-minute and per-day limits per model.';
  if (r.image_gen && provider === 'openai') { r.tools = false; r.reasoning = false; r.reasoning_params = []; r.streaming = false; }
  return r;
}

export function fromAnthropic(m: Record<string, any>): ModelRow | null {
  const id = String(m.id || ''); if (!id) return null;
  const r = { ...base('anthropic', id), ...inferFamily('anthropic', id) } as ModelRow;
  r.display_name = String(m.display_name || id); r.input_modalities = ['text', 'image', 'file']; r.vision = true; r.files = true; r.tools = true;
  r.context_length = 200000; r.cost_class = 'paid'; r.meta.inferred = true;
  return r;
}

export function pollinationsModels(): ModelRow[] {
  return ['flux', 'turbo'].map((id) => ({ ...base('pollinations', id), display_name: 'Pollinations · ' + id, description: 'Free public image generation (pollinations.ai), no key.',
    input_modalities: ['text'], output_modalities: ['image'], image_gen: true, streaming: false, cost_class: 'free' as const, limitations: 'Public service: rate-limited, no SLA, prompts are visible to the service.' }));
}

// =====================================================================
// Reasoning levels → provider parameters (only parameters the model supports are produced)
// =====================================================================
export interface ReasoningPlan { body: Record<string, unknown>; applied: string; note: string | null; maxTokensFactor: number }
const EFFORT: Record<Level, string> = { low: 'low', normal: 'low', medium: 'medium', high: 'high', max: 'high' };
export function reasoningFor(row: (Pick<ModelRow, 'provider' | 'model_id' | 'reasoning' | 'reasoning_params'> & { meta?: Record<string, unknown> }) | null, level: Level, kind: string): ReasoningPlan {
  const none = (note: string | null): ReasoningPlan => ({ body: {}, applied: 'default', note, maxTokensFactor: 1 });
  if (!row || !row.reasoning || !row.reasoning_params?.length) return none(level === 'normal' ? null : 'no_reasoning_control');
  const p = row.reasoning_params; const id = row.model_id.toLowerCase();
  const factor = level === 'max' ? 2.5 : level === 'high' ? 1.8 : level === 'medium' ? 1.3 : 1;
  if (kind === 'gemini') {
    if (p.includes('level')) { const lv = level === 'low' || level === 'normal' ? 'low' : 'high'; return { body: { thinkingConfig: { thinkingLevel: lv, includeThoughts: false } }, applied: lv, note: ['normal', 'medium', 'max'].includes(level) ? 'two_levels' : null, maxTokensFactor: factor }; }
    const pro = /pro/.test(id);
    const budget = { low: pro ? 128 : 0, normal: 1024, medium: 4096, high: 12288, max: 24576 }[level];
    return { body: { thinkingConfig: { thinkingBudget: budget, includeThoughts: false } }, applied: 'budget ' + budget, note: null, maxTokensFactor: factor };
  }
  if (kind === 'anthropic') {
    if (level === 'low' || level === 'normal') return { body: {}, applied: 'off', note: null, maxTokensFactor: 1 };
    const budget = { medium: 2048, high: 8000, max: 16000 }[level as 'medium' | 'high' | 'max'];
    return { body: { thinking: { type: 'enabled', budget_tokens: budget } }, applied: 'budget ' + budget, note: null, maxTokensFactor: factor };
  }
  // OpenAI-compatible dialects
  if (row.provider === 'openrouter') {
    // the efforts this model really accepts (from the OpenRouter catalog); otherwise the common three
    const ef = row.meta?.efforts;
    const efforts = (Array.isArray(ef) && ef.length ? ef.map(String) : ['low', 'medium', 'high']).filter((e) => e !== 'none');
    const want: Record<Level, string[]> = { low: ['minimal', 'low'], normal: ['low', 'medium'], medium: ['medium', 'high', 'low'], high: ['high', 'xhigh', 'medium'], max: ['max', 'xhigh', 'high'] };
    const eff = want[level].find((e) => efforts.includes(e)) || (LEVELS.indexOf(level) >= 3 ? efforts[efforts.length - 1] : efforts[0]) || 'medium';
    const exact = want[level][0] === eff;
    return { body: { reasoning: { effort: eff, exclude: true } }, applied: eff, note: exact ? null : 'nearest_level', maxTokensFactor: factor };
  }
  if (row.provider === 'groq') {
    if (p.includes('effort')) return { body: { reasoning_effort: EFFORT[level], include_reasoning: false }, applied: EFFORT[level], note: level === 'normal' || level === 'max' ? 'three_levels' : null, maxTokensFactor: factor };
    if (p.includes('toggle')) { const on = !(level === 'low' || level === 'normal'); return { body: { reasoning_effort: on ? 'default' : 'none', reasoning_format: 'hidden' }, applied: on ? 'on' : 'off', note: 'on_off', maxTokensFactor: factor }; }
    return { body: { reasoning_format: 'hidden' }, applied: 'default', note: 'no_reasoning_control', maxTokensFactor: factor };
  }
  if (row.provider === 'openai') {
    const eff = p.includes('minimal') && level === 'low' ? 'minimal' : EFFORT[level];
    return { body: { reasoning_effort: eff }, applied: eff, note: level === 'normal' || level === 'max' ? 'three_levels' : null, maxTokensFactor: factor };
  }
  return none('no_reasoning_control');
}
/** Does an error body say that a reasoning parameter is not accepted? (then the request is retried once without it) */
export const reasoningRejected = (status: number, body: string) => status === 400 && /reasoning|thinking|unsupported (parameter|value)|unknown (field|parameter)|not supported/i.test(body);
