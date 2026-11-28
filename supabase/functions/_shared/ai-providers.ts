// AF STUDIO Phase 4.1 — provider adapters + BYOK encryption (Deno, server only).
// One interface for every cloud provider: OpenAI-compatible chat completions (Groq, OpenRouter, OpenAI,
// self-hosted Ollama /v1) and Google Gemini (generateContent, kept in ai-chat/index.ts because of web search).
// Keys are passed in per call and never logged; error details are masked.

import { fromOpenRouter, fromGemini, fromOpenAICompatible, fromAnthropic, pollinationsModels, reasoningRejected, type ModelRow } from './ai-catalog.ts';

// Phase 4.2: messages may carry images (vision models) — Part[] instead of a string.
export type Part = { type: 'text'; text: string } | { type: 'image'; mime: string; data: string };
export interface ChatMsg { role: 'system' | 'user' | 'assistant'; content: string | Part[] }
export interface GenImage { mime: string; data: string } // base64
export interface CallResult {
  ok: boolean; reply: string; truncated: boolean; tokensIn: number; tokensOut: number;
  code?: string; status?: number; detail?: string; retryAfter?: number | null;
  remainingRequests?: number | null; remainingTokens?: number | null;
  images?: GenImage[]; reasoningDropped?: boolean; sources?: { title: string; url: string }[];
}
export const textOf = (c: ChatMsg['content']) => (typeof c === 'string' ? c : c.filter((p) => p.type === 'text').map((p) => (p as { text: string }).text).join('\n'));
const toOpenAIContent = (c: ChatMsg['content']) => (typeof c === 'string' ? c : c.map((p) => (p.type === 'text' ? { type: 'text', text: p.text } : { type: 'image_url', image_url: { url: `data:${p.mime};base64,${p.data}` } })));

/** Masks anything that looks like a key in provider error text. */
export function maskSecrets(s: string): string {
  return String(s || '').replace(/(sk-ant|sk|gsk|sk-or|AIza|tvly)[\w-]{10,}/g, '***').replace(/Bearer\s+[\w.-]+/gi, 'Bearer ***').slice(0, 200);
}
/** Maps an HTTP failure of a provider to an AF error code. */
export function errorCode(status: number, body: string): string {
  if (status === 401 || status === 403) return 'provider_auth';
  if (status === 404) return 'provider_model';
  if (status === 402) return 'provider_quota';
  if (status === 429) return /quota|billing|exceeded|insufficient|credits|per day|PerDay|daily/i.test(body) ? 'provider_quota' : 'provider_busy';
  if (status === 408 || status === 504) return 'provider_timeout';
  if (status === 413 || /context|too long|maximum context/i.test(body)) return 'provider_context';
  return 'provider_error';
}
const num = (v: string | null) => (v != null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null);
function retryAfterSec(h: Headers): number | null {
  const ra = h.get('retry-after'); if (ra && Number.isFinite(Number(ra))) return Number(ra);
  const r = h.get('x-ratelimit-reset-requests') || h.get('x-ratelimit-reset-tokens') || '';
  const m = /^(?:(\d+)m)?(?:([\d.]+)s)?$/.exec(r); if (m && (m[1] || m[2])) return Math.ceil(Number(m[1] || 0) * 60 + Number(m[2] || 0));
  return null;
}
function shortReason(body: string): string {
  try { const j = JSON.parse(body); const e = j?.error ?? j; return maskSecrets(String(e?.message ?? e?.code ?? e?.type ?? body)); } catch { return maskSecrets(body); }
}

/** OpenAI-compatible chat completion (non-streaming). extra = provider parameters (reasoning, plugins, modalities). */
export async function callOpenAI(o: { baseUrl: string; key?: string; model: string; messages: ChatMsg[]; temperature: number; maxTokens: number; timeoutMs?: number; headers?: Record<string, string>; extra?: Record<string, unknown>; reasoningKeys?: string[] }): Promise<CallResult> {
  const run = async (extra: Record<string, unknown>): Promise<CallResult> => {
    const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), o.timeoutMs ?? 90_000);
    try {
      const body: Record<string, unknown> = { model: o.model, messages: o.messages.map((m) => ({ role: m.role, content: toOpenAIContent(m.content) })), max_tokens: o.maxTokens, stream: false, ...extra };
      if (!('reasoning_effort' in extra && /^o\d|gpt-5/.test(o.model))) body.temperature = o.temperature; // OpenAI reasoning models reject temperature
      const res = await fetch(o.baseUrl.replace(/\/$/, '') + '/chat/completions', {
        method: 'POST', signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json', ...(o.key ? { Authorization: 'Bearer ' + o.key } : {}), ...(o.headers || {}) },
        body: JSON.stringify(body),
      });
      const remainingRequests = num(res.headers.get('x-ratelimit-remaining-requests'));
      const remainingTokens = num(res.headers.get('x-ratelimit-remaining-tokens'));
      if (!res.ok) {
        const txt = (await res.text()).slice(0, 1200);
        return { ok: false, reply: '', truncated: false, tokensIn: 0, tokensOut: 0, code: errorCode(res.status, txt), status: res.status, detail: shortReason(txt), retryAfter: retryAfterSec(res.headers), remainingRequests, remainingTokens };
      }
      const data = await res.json();
      const ch = data?.choices?.[0];
      const content = ch?.message?.content;
      const reply = (typeof content === 'string' ? content : Array.isArray(content) ? content.map((x: { text?: string }) => x?.text ?? '').join('') : '').replace(/<think>[\s\S]*?<\/think>\s*/g, '').trim();
      const images: GenImage[] = (ch?.message?.images || []).map((im: { image_url?: { url?: string } }) => /^data:([^;]+);base64,(.+)$/.exec(String(im?.image_url?.url || ''))).filter(Boolean).map((m: RegExpExecArray) => ({ mime: m[1], data: m[2] }));
      const sources = (ch?.message?.annotations || []).filter((a: { type?: string }) => a?.type === 'url_citation').map((a: { url_citation?: { title?: string; url?: string } }) => ({ title: String(a.url_citation?.title || ''), url: String(a.url_citation?.url || '') })).filter((s: { url: string }) => /^https:\/\//.test(s.url));
      return { ok: true, reply, truncated: ch?.finish_reason === 'length', tokensIn: Number(data?.usage?.prompt_tokens) || 0, tokensOut: Number(data?.usage?.completion_tokens) || 0, remainingRequests, remainingTokens, images, sources };
    } catch (e) {
      return { ok: false, reply: '', truncated: false, tokensIn: 0, tokensOut: 0, code: (e as Error)?.name === 'AbortError' ? 'provider_timeout' : 'provider_network', detail: maskSecrets(String((e as Error)?.message || e)) };
    } finally { clearTimeout(timer); }
  };
  const extra = o.extra || {};
  const r = await run(extra);
  // a model that does not accept the reasoning parameters is asked once more without them (the user is told)
  const rk = (o.reasoningKeys || []).filter((k) => k in extra);
  if (!r.ok && rk.length && reasoningRejected(r.status || 0, r.detail || '')) {
    const rest = { ...extra }; rk.forEach((k) => delete rest[k]);
    const r2 = await run(rest); r2.reasoningDropped = true; return r2;
  }
  return r;
}

/** Anthropic Messages API (system separate, images as base64 sources, optional extended thinking). */
export async function callAnthropic(o: { key: string; model: string; messages: ChatMsg[]; temperature: number; maxTokens: number; thinking?: Record<string, unknown> | null; timeoutMs?: number }): Promise<CallResult> {
  const system = o.messages.filter((m) => m.role === 'system').map((m) => textOf(m.content)).join('\n\n');
  const msgs = o.messages.filter((m) => m.role !== 'system').map((m) => ({ role: m.role, content: typeof m.content === 'string' ? m.content
    : m.content.map((p) => (p.type === 'text' ? { type: 'text', text: p.text } : { type: 'image', source: { type: 'base64', media_type: p.mime, data: p.data } })) }));
  const run = async (thinking: Record<string, unknown> | null): Promise<CallResult> => {
    const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), o.timeoutMs ?? 120_000);
    try {
      const budget = Number((thinking as { budget_tokens?: number } | null)?.budget_tokens) || 0;
      const body: Record<string, unknown> = { model: o.model, system, messages: msgs, max_tokens: Math.max(o.maxTokens, budget + 1024), ...(thinking ? { thinking } : { temperature: o.temperature }) };
      const res = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json', 'x-api-key': o.key, 'anthropic-version': '2023-06-01' }, body: JSON.stringify(body) });
      if (!res.ok) { const txt = (await res.text()).slice(0, 1200); return { ok: false, reply: '', truncated: false, tokensIn: 0, tokensOut: 0, code: res.status === 529 ? 'provider_busy' : errorCode(res.status, txt), status: res.status, detail: shortReason(txt), retryAfter: retryAfterSec(res.headers) }; }
      const data = await res.json();
      const reply = (data?.content || []).filter((c: { type?: string }) => c?.type === 'text').map((c: { text?: string }) => c.text ?? '').join('').trim();
      return { ok: true, reply, truncated: data?.stop_reason === 'max_tokens', tokensIn: Number(data?.usage?.input_tokens) || 0, tokensOut: Number(data?.usage?.output_tokens) || 0 };
    } catch (e) {
      return { ok: false, reply: '', truncated: false, tokensIn: 0, tokensOut: 0, code: (e as Error)?.name === 'AbortError' ? 'provider_timeout' : 'provider_network', detail: maskSecrets(String((e as Error)?.message || e)) };
    } finally { clearTimeout(timer); }
  };
  const r = await run(o.thinking || null);
  if (!r.ok && o.thinking && reasoningRejected(r.status || 0, r.detail || '')) { const r2 = await run(null); r2.reasoningDropped = true; return r2; }
  return r;
}

/** Gemini generateContent without web grounding (tasks, image generation). gen = extra generationConfig. */
export async function callGemini(o: { key: string; model: string; messages: ChatMsg[]; temperature: number; maxTokens: number; gen?: Record<string, unknown>; timeoutMs?: number }): Promise<CallResult> {
  const system = o.messages.filter((m) => m.role === 'system').map((m) => textOf(m.content)).join('\n\n');
  const contents = o.messages.filter((m) => m.role !== 'system').map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user',
    parts: typeof m.content === 'string' ? [{ text: m.content }] : m.content.map((p) => (p.type === 'text' ? { text: p.text } : { inline_data: { mime_type: p.mime, data: p.data } })) }));
  const run = async (gen: Record<string, unknown>): Promise<CallResult> => {
    const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), o.timeoutMs ?? 120_000);
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${o.model.replace(/[^a-z0-9.\-]/gi, '')}:generateContent`, { method: 'POST', signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': o.key },
        body: JSON.stringify({ ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}), contents, generationConfig: { temperature: o.temperature, maxOutputTokens: o.maxTokens, ...gen } }) });
      if (!res.ok) { const txt = (await res.text()).slice(0, 1200); return { ok: false, reply: '', truncated: false, tokensIn: 0, tokensOut: 0, code: errorCode(res.status, txt), status: res.status, detail: shortReason(txt) }; }
      const data = await res.json(); const cand = data?.candidates?.[0];
      const parts = cand?.content?.parts ?? [];
      const reply = parts.filter((x: { text?: string; thought?: boolean }) => x.text && !x.thought).map((x: { text: string }) => x.text).join('').trim();
      const images = parts.filter((x: { inlineData?: { data?: string } }) => x.inlineData?.data).map((x: { inlineData: { mimeType?: string; data: string } }) => ({ mime: x.inlineData.mimeType || 'image/png', data: x.inlineData.data }));
      return { ok: true, reply, images, truncated: cand?.finishReason === 'MAX_TOKENS', tokensIn: Number(data?.usageMetadata?.promptTokenCount) || 0, tokensOut: Number(data?.usageMetadata?.candidatesTokenCount) || 0 };
    } catch (e) {
      return { ok: false, reply: '', truncated: false, tokensIn: 0, tokensOut: 0, code: (e as Error)?.name === 'AbortError' ? 'provider_timeout' : 'provider_network', detail: maskSecrets(String((e as Error)?.message || e)) };
    } finally { clearTimeout(timer); }
  };
  const gen = o.gen || {};
  const r = await run(gen);
  if (!r.ok && 'thinkingConfig' in gen && reasoningRejected(r.status || 0, r.detail || '')) { const rest = { ...gen }; delete rest.thinkingConfig; const r2 = await run(rest); r2.reasoningDropped = true; return r2; }
  return r;
}

/** Pollinations: free public image endpoint (no key). Returns one image. */
export async function callPollinations(o: { model: string; prompt: string; width?: number; height?: number; timeoutMs?: number }): Promise<CallResult> {
  const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), o.timeoutMs ?? 90_000);
  try {
    const seed = Math.floor(Math.random() * 1e9);
    const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(o.prompt.slice(0, 1500))}?model=${encodeURIComponent(o.model)}&width=${o.width || 1024}&height=${o.height || 1024}&nologo=true&safe=true&seed=${seed}`;
    const res = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': 'AFStudio/1.0' } });
    const ct = res.headers.get('content-type') || '';
    if (!res.ok || !/^image\//.test(ct)) { const txt = res.ok ? 'not an image' : (await res.text()).slice(0, 300); return { ok: false, reply: '', truncated: false, tokensIn: 0, tokensOut: 0, code: res.status === 429 ? 'provider_busy' : 'provider_error', status: res.status, detail: shortReason(txt) }; }
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.length > 12_000_000) return { ok: false, reply: '', truncated: false, tokensIn: 0, tokensOut: 0, code: 'provider_error', detail: 'image too large' };
    return { ok: true, reply: '', truncated: false, tokensIn: 0, tokensOut: 0, images: [{ mime: ct.split(';')[0], data: b64(buf) }] };
  } catch (e) {
    return { ok: false, reply: '', truncated: false, tokensIn: 0, tokensOut: 0, code: (e as Error)?.name === 'AbortError' ? 'provider_timeout' : 'provider_network', detail: maskSecrets(String((e as Error)?.message || e)) };
  } finally { clearTimeout(timer); }
}

/** OpenAI Images API (gpt-image-1 / dall-e) — paid; used only for BYOK or an explicitly paid, budgeted platform model. */
export async function callOpenAIImage(o: { baseUrl: string; key: string; model: string; prompt: string; timeoutMs?: number }): Promise<CallResult> {
  const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), o.timeoutMs ?? 120_000);
  try {
    const res = await fetch(o.baseUrl.replace(/\/$/, '') + '/images/generations', { method: 'POST', signal: ctrl.signal, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + o.key },
      body: JSON.stringify({ model: o.model, prompt: o.prompt.slice(0, 3000), n: 1, size: '1024x1024', ...(/dall-e/.test(o.model) ? { response_format: 'b64_json' } : {}) }) });
    const txt = await res.text();
    if (!res.ok) return { ok: false, reply: '', truncated: false, tokensIn: 0, tokensOut: 0, code: errorCode(res.status, txt), status: res.status, detail: shortReason(txt) };
    const d = JSON.parse(txt)?.data?.[0];
    if (!d?.b64_json) return { ok: false, reply: '', truncated: false, tokensIn: 0, tokensOut: 0, code: 'provider_error', detail: 'no image in the response' };
    return { ok: true, reply: String(d.revised_prompt || ''), truncated: false, tokensIn: 0, tokensOut: 0, images: [{ mime: 'image/png', data: d.b64_json }] };
  } catch (e) {
    return { ok: false, reply: '', truncated: false, tokensIn: 0, tokensOut: 0, code: (e as Error)?.name === 'AbortError' ? 'provider_timeout' : 'provider_network', detail: maskSecrets(String((e as Error)?.message || e)) };
  } finally { clearTimeout(timer); }
}

/** Full model discovery (normalised registry rows) through the provider's own models API. */
export async function discoverModels(o: { provider: string; kind: string; baseUrl: string | null; key: string; timeoutMs?: number }): Promise<{ ok: boolean; rows: ModelRow[]; code?: string; status?: number; detail?: string }> {
  if (o.kind === 'pollinations') return { ok: true, rows: pollinationsModels() };
  const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), o.timeoutMs ?? 15_000);
  try {
    const url = o.kind === 'gemini' ? 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000'
      : o.kind === 'anthropic' ? 'https://api.anthropic.com/v1/models?limit=100'
      : o.provider === 'openrouter' ? 'https://openrouter.ai/api/v1/models' : (o.baseUrl || '').replace(/\/$/, '') + '/models';
    const headers: Record<string, string> = o.kind === 'gemini' ? { 'x-goog-api-key': o.key } : o.kind === 'anthropic' ? { 'x-api-key': o.key, 'anthropic-version': '2023-06-01' } : (o.key ? { Authorization: 'Bearer ' + o.key } : {});
    const res = await fetch(url, { signal: ctrl.signal, headers });
    const txt = await res.text();
    if (!res.ok) return { ok: false, rows: [], code: errorCode(res.status, txt), status: res.status, detail: shortReason(txt) };
    const j = JSON.parse(txt);
    const list: Record<string, unknown>[] = j.models || j.data || [];
    const rows = list.map((m) => (o.kind === 'gemini' ? fromGemini(m) : o.kind === 'anthropic' ? fromAnthropic(m) : o.provider === 'openrouter' ? fromOpenRouter(m) : fromOpenAICompatible(o.provider, m))).filter(Boolean) as ModelRow[];
    return { ok: true, rows: rows.slice(0, 1000) };
  } catch (e) {
    return { ok: false, rows: [], code: (e as Error)?.name === 'AbortError' ? 'provider_timeout' : 'provider_network', detail: maskSecrets(String((e as Error)?.message || e)) };
  } finally { clearTimeout(timer); }
}

/** Model ids reachable with a key (BYOK check, admin test). */
export async function listModels(kind: string, baseUrl: string | null, key: string, timeoutMs = 12_000, provider = ''): Promise<{ ok: boolean; models: { id: string; ctx?: number; vision?: boolean }[]; rows?: ModelRow[]; code?: string; status?: number; detail?: string }> {
  const prov = provider || (kind === 'gemini' ? 'gemini' : kind === 'anthropic' ? 'anthropic' : /openrouter/.test(baseUrl || '') ? 'openrouter' : /groq/.test(baseUrl || '') ? 'groq' : 'openai');
  const r = await discoverModels({ provider: prov, kind, baseUrl, key, timeoutMs });
  return { ok: r.ok, models: r.rows.map((m) => ({ id: m.model_id, ctx: m.context_length ?? undefined, vision: m.vision })), rows: r.rows, code: r.code, status: r.status, detail: r.detail };
}

// ---------------------------------------------------------------- BYOK encryption (AES-GCM 256)
const enc = new TextEncoder(); const dec = new TextDecoder();
const b64 = (u: Uint8Array) => { let s = ''; for (const c of u) s += String.fromCharCode(c); return btoa(s); };
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function aesKey(secret: string): Promise<CryptoKey> {
  const raw = await crypto.subtle.digest('SHA-256', enc.encode('af-byok-v1:' + secret));
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
/** The secret must be set in Edge Function secrets (AF_BYOK_SECRET, ≥ 32 characters). */
export const byokSecret = (): string | null => { const s = Deno.env.get('AF_BYOK_SECRET') || ''; return s.length >= 32 ? s : null; };
/** aad binds a ciphertext to its owner and provider: a row copied to another user cannot be decrypted. */
export async function encryptKey(plain: string, aad: string, secret: string): Promise<{ ciphertext: string; iv: string }> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(aad) }, await aesKey(secret), enc.encode(plain));
  return { ciphertext: b64(new Uint8Array(ct)), iv: b64(iv) };
}
export async function decryptKey(ciphertext: string, iv: string, aad: string, secret: string): Promise<string | null> {
  try {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv), additionalData: enc.encode(aad) }, await aesKey(secret), unb64(ciphertext));
    return dec.decode(pt);
  } catch { return null; }
}
/** Basic shape check of a pasted key (no network). */
export function keyLooksValid(provider: string, key: string): boolean {
  const k = String(key || '').trim();
  if (k.length < 20 || k.length > 300 || /\s/.test(k)) return false;
  if (provider === 'gemini') return /^AIza[\w-]{30,}$/.test(k);
  if (provider === 'groq') return /^gsk_[\w]{20,}$/.test(k);
  if (provider === 'openrouter') return /^sk-or-[\w-]{20,}$/.test(k);
  if (provider === 'openai') return /^sk-[\w-]{20,}$/.test(k);
  if (provider === 'anthropic') return /^sk-ant-[\w-]{20,}$/.test(k);
  return true;
}
