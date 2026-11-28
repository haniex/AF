// AF STUDIO Phase 4.1 — provider adapters + BYOK encryption (Deno, server only).
// One interface for every cloud provider: OpenAI-compatible chat completions (Groq, OpenRouter, OpenAI,
// self-hosted Ollama /v1) and Google Gemini (generateContent, kept in ai-chat/index.ts because of web search).
// Keys are passed in per call and never logged; error details are masked.

export interface ChatMsg { role: 'system' | 'user' | 'assistant'; content: string }
export interface CallResult {
  ok: boolean; reply: string; truncated: boolean; tokensIn: number; tokensOut: number;
  code?: string; status?: number; detail?: string; retryAfter?: number | null;
  remainingRequests?: number | null; remainingTokens?: number | null;
}

/** Masks anything that looks like a key in provider error text. */
export function maskSecrets(s: string): string {
  return String(s || '').replace(/(sk|gsk|sk-or|AIza)[\w-]{10,}/g, '***').replace(/Bearer\s+[\w.-]+/gi, 'Bearer ***').slice(0, 200);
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

/** OpenAI-compatible chat completion (non-streaming). */
export async function callOpenAI(o: { baseUrl: string; key?: string; model: string; messages: ChatMsg[]; temperature: number; maxTokens: number; timeoutMs?: number; headers?: Record<string, string> }): Promise<CallResult> {
  const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), o.timeoutMs ?? 60_000);
  try {
    const res = await fetch(o.baseUrl.replace(/\/$/, '') + '/chat/completions', {
      method: 'POST', signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', ...(o.key ? { Authorization: 'Bearer ' + o.key } : {}), ...(o.headers || {}) },
      body: JSON.stringify({ model: o.model, messages: o.messages, temperature: o.temperature, max_tokens: o.maxTokens, stream: false }),
    });
    const remainingRequests = num(res.headers.get('x-ratelimit-remaining-requests'));
    const remainingTokens = num(res.headers.get('x-ratelimit-remaining-tokens'));
    if (!res.ok) {
      const txt = (await res.text()).slice(0, 1000);
      return { ok: false, reply: '', truncated: false, tokensIn: 0, tokensOut: 0, code: errorCode(res.status, txt), status: res.status, detail: shortReason(txt), retryAfter: retryAfterSec(res.headers), remainingRequests, remainingTokens };
    }
    const data = await res.json();
    const ch = data?.choices?.[0];
    const reply = String(ch?.message?.content ?? '').replace(/^<think>[\s\S]*?<\/think>\s*/, '').trim();
    return { ok: true, reply, truncated: ch?.finish_reason === 'length', tokensIn: Number(data?.usage?.prompt_tokens) || 0, tokensOut: Number(data?.usage?.completion_tokens) || 0, remainingRequests, remainingTokens };
  } catch (e) {
    return { ok: false, reply: '', truncated: false, tokensIn: 0, tokensOut: 0, code: (e as Error)?.name === 'AbortError' ? 'provider_timeout' : 'provider_network', detail: maskSecrets(String((e as Error)?.message || e)) };
  } finally { clearTimeout(timer); }
}

/** Model discovery: GET /models (OpenAI-compatible) or Gemini models.list. Returns ids. */
export async function listModels(kind: 'gemini' | 'openai', baseUrl: string | null, key: string, timeoutMs = 12_000): Promise<{ ok: boolean; models: { id: string; ctx?: number; vision?: boolean }[]; code?: string; status?: number; detail?: string }> {
  const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const url = kind === 'gemini' ? 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=200' : (baseUrl || '').replace(/\/$/, '') + '/models';
    const res = await fetch(url, { signal: ctrl.signal, headers: kind === 'gemini' ? { 'x-goog-api-key': key } : (key ? { Authorization: 'Bearer ' + key } : {}) });
    const txt = await res.text();
    if (!res.ok) return { ok: false, models: [], code: errorCode(res.status, txt), status: res.status, detail: shortReason(txt) };
    const j = JSON.parse(txt);
    const models = kind === 'gemini'
      ? (j.models || []).filter((m: { supportedGenerationMethods?: string[] }) => (m.supportedGenerationMethods || []).includes('generateContent'))
        .map((m: { name: string; inputTokenLimit?: number }) => ({ id: String(m.name).replace(/^models\//, ''), ctx: m.inputTokenLimit, vision: true }))
      : (j.data || j.models || []).map((m: { id?: string; name?: string; context_length?: number; context_window?: number; architecture?: { input_modalities?: string[] } }) => ({
          id: String(m.id || m.name || ''), ctx: m.context_length || m.context_window, vision: (m.architecture?.input_modalities || []).includes('image') || undefined,
        })).filter((m: { id: string }) => m.id && !/whisper|tts|embed|guard|moderation|dall-e|audio|image-gen|transcri/i.test(m.id));
    return { ok: true, models: models.slice(0, 300) };
  } catch (e) {
    return { ok: false, models: [], code: (e as Error)?.name === 'AbortError' ? 'provider_timeout' : 'provider_network', detail: maskSecrets(String((e as Error)?.message || e)) };
  } finally { clearTimeout(timer); }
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
  return true;
}
