// =====================================================================
// AF STUDIO Phase 4.1 — personal local AI through Ollama (browser → the user's own computer).
// Requests go ONLY to http://localhost / 127.0.0.1 / [::1] (any other address is refused here and by the
// page CSP), so a prompt can never leave for an unexpected remote endpoint. Nothing here is a secret:
// the settings (address, model) are kept per user on this device; history is saved through AF STUDIO.
//
// Requirements on the user's computer (explained in the AI settings page):
//  • Ollama running (ollama serve) and at least one model pulled (ollama pull qwen2.5:7b …);
//  • OLLAMA_ORIGINS must allow this site, e.g. OLLAMA_ORIGINS=https://haniex.github.io
//    (otherwise the browser blocks the response — CORS);
//  • Chrome / Edge may ask to allow access to devices on the local network — allow it.
//    Safari blocks http://localhost from https pages.
// =====================================================================
export const DEFAULT_URL = 'http://localhost:11434';
const KEY = (uid) => `af.ollama.${uid || 'anon'}`;
const DEFAULTS = { enabled: false, url: DEFAULT_URL, model: '', timeout: 120, connected: false, checked_at: 0, models: [] };

/** Only loopback addresses are accepted (http or https, any port, no path tricks). */
export function normalizeUrl(input) {
  const s = String(input || '').trim().replace(/\/+$/, '');
  const m = /^(https?):\/\/(localhost|127\.0\.0\.1|\[::1\])(?::(\d{1,5}))?$/i.exec(s);
  if (!m) return null;
  const port = m[3] ? Number(m[3]) : null;
  if (port !== null && (port < 1 || port > 65535)) return null;
  return `${m[1].toLowerCase()}://${m[2].toLowerCase()}${port ? ':' + port : ''}`;
}

export function getLocal(uid) {
  try {
    const v = JSON.parse(localStorage.getItem(KEY(uid)) || 'null') || {};
    const url = normalizeUrl(v.url) || DEFAULT_URL;
    return { ...DEFAULTS, ...v, url, timeout: Math.min(Math.max(Number(v.timeout) || 120, 10), 600), models: Array.isArray(v.models) ? v.models.slice(0, 200) : [] };
  } catch (_) { return { ...DEFAULTS }; }
}
export function setLocal(uid, patch) {
  const next = { ...getLocal(uid), ...patch };
  if (patch.url !== undefined) next.url = normalizeUrl(patch.url) || DEFAULT_URL;
  try { localStorage.setItem(KEY(uid), JSON.stringify(next)); } catch (_) { /* private mode */ }
  window.dispatchEvent(new CustomEvent('af:local-ai'));
  return next;
}
/** Ready to answer: enabled, checked recently and a model is chosen. */
export const isReady = (c) => !!(c && c.enabled && c.connected && c.model);

const FAMILIES = [['qwen', 'Qwen'], ['gemma', 'Gemma'], ['deepseek', 'DeepSeek'], ['llama', 'Llama'], ['mistral', 'Mistral'], ['phi', 'Phi'], ['gpt-oss', 'GPT-OSS'], ['llava', 'LLaVA']];
export function familyOf(name, details = {}) {
  const s = `${details.family || ''} ${(details.families || []).join(' ')} ${name || ''}`.toLowerCase();
  const f = FAMILIES.find(([k]) => s.includes(k));
  return f ? f[1] : (details.family || '');
}
/** Ollama /api/tags → compact list for the UI. */
export function parseModels(tags) {
  return (tags?.models || []).map((m) => ({
    name: String(m.name || m.model || ''), size: Number(m.size) || 0, family: familyOf(m.name, m.details || {}),
    params: String(m.details?.parameter_size || ''), quant: String(m.details?.quantization_level || ''), modified: m.modified_at || null,
    vision: /llava|vision|vl\b|-vl|gemma3/i.test(String(m.name)) || (m.details?.families || []).includes('clip'),
  })).filter((m) => m.name).sort((a, b) => a.name.localeCompare(b.name));
}

function withTimeout(ms, outer) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(new DOMException('timeout', 'TimeoutError')), ms);
  const onAbort = () => ctrl.abort(outer.reason);
  if (outer) { if (outer.aborted) ctrl.abort(outer.reason); else outer.addEventListener('abort', onAbort, { once: true }); }
  return { signal: ctrl.signal, done: () => { clearTimeout(timer); outer?.removeEventListener?.('abort', onAbort); } };
}
const err = (code, detail = '') => Object.assign(new Error(code), { code, detail: String(detail).slice(0, 200) });
function classifyFetchError(e) {
  if (e?.name === 'TimeoutError' || e?.message === 'timeout') return err('local_timeout');
  if (e?.name === 'AbortError') return err('local_aborted');
  return err('local_unreachable', e?.message || ''); // not running, wrong port, CORS (OLLAMA_ORIGINS) or blocked by the browser
}

/** Connection test: version + installed models. Never throws; returns { ok, code?, version?, models[] }. */
export async function testConnection(urlInput) {
  const url = normalizeUrl(urlInput);
  if (!url) return { ok: false, code: 'local_bad_url', models: [] };
  const t = withTimeout(5000);
  try {
    const v = await fetch(url + '/api/version', { signal: t.signal, cache: 'no-store' });
    if (!v.ok) return { ok: false, code: 'local_http', status: v.status, models: [] };
    const version = (await v.json().catch(() => ({}))).version || '';
    const tags = await fetch(url + '/api/tags', { signal: t.signal, cache: 'no-store' });
    if (!tags.ok) return { ok: false, code: 'local_http', status: tags.status, version, models: [] };
    const models = parseModels(await tags.json());
    return { ok: true, version, models, code: models.length ? null : 'local_no_models' };
  } catch (e) { const x = classifyFetchError(e); return { ok: false, code: x.code, detail: x.detail, models: [] }; }
  finally { t.done(); }
}

/**
 * Streaming chat with the local model (Ollama /api/chat, NDJSON). Calls onToken(fullText) while it streams.
 * Resolves { text, tokensIn, tokensOut, truncated } or throws {code: local_*}.
 */
/**
 * Phase 4.2: reasoning of local models. Ollama's `think` flag works only for thinking models (DeepSeek-R1, Qwen3,
 * GPT-OSS, Magistral …); GPT-OSS takes an effort ('low' | 'medium' | 'high'). Other models: nothing is sent.
 */
export function localThink(model, level = 'normal') {
  const m = String(model || '').toLowerCase();
  if (/gpt-oss/.test(m)) return { think: level === 'low' || level === 'normal' ? 'low' : level === 'medium' ? 'medium' : 'high', note: level === 'normal' || level === 'max' ? 'three_levels' : null };
  if (/deepseek-r1|qwen3|qwq|magistral|thinking|phi4-reasoning|cogito/.test(m)) return { think: !(level === 'low' || level === 'normal'), note: 'on_off' };
  return { think: undefined, note: level === 'normal' ? null : 'no_reasoning_control' };
}
export async function chat({ url: urlInput, model, messages, temperature = 0.6, maxTokens = 2048, timeoutSec = 120, signal, onToken, level = 'normal' }) {
  const url = normalizeUrl(urlInput);
  if (!url) throw err('local_bad_url');
  if (!model) throw err('local_no_model');
  const t = withTimeout(timeoutSec * 1000, signal);
  let res;
  try {
    res = await fetch(url + '/api/chat', {
      method: 'POST', signal: t.signal, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages, stream: true, options: { temperature, num_predict: maxTokens }, ...(localThink(model, level).think !== undefined ? { think: localThink(model, level).think } : {}) }),
    });
  } catch (e) { t.done(); throw classifyFetchError(e); }
  if (!res.ok) {
    const txt = await res.text().catch(() => ''); t.done();
    throw err(res.status === 404 ? 'local_model_missing' : 'local_http', txt.slice(0, 200));
  }
  const reader = res.body.getReader(); const dec = new TextDecoder();
  let buf = ''; let text = ''; let tokensIn = 0; let tokensOut = 0; let truncated = false; let last = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
        if (!line) continue;
        let j; try { j = JSON.parse(line); } catch (_) { continue; }
        if (j.error) throw err('local_model_error', j.error);
        if (j.message?.content) text += j.message.content;
        if (j.done) { tokensIn = j.prompt_eval_count || 0; tokensOut = j.eval_count || 0; truncated = j.done_reason === 'length'; }
      }
      const now = Date.now();
      if (onToken && now - last > 50) { last = now; onToken(stripThinking(text)); }
    }
  } catch (e) { if (e.code) throw e; throw classifyFetchError(e); }
  finally { t.done(); }
  text = stripThinking(text).trim();
  onToken?.(text);
  if (!text) throw err('local_empty');
  return { text, tokensIn, tokensOut, truncated };
}
/** Reasoning models (DeepSeek-R1, Qwen3…) print <think>…</think> before the answer — it is not shown. */
export const stripThinking = (s) => String(s || '').replace(/<think>[\s\S]*?(<\/think>|$)\s*/g, '');
export const fmtBytes = (b) => (b >= 1e9 ? (b / 1e9).toFixed(1) + ' GB' : b >= 1e6 ? Math.round(b / 1e6) + ' MB' : b ? Math.round(b / 1e3) + ' KB' : '');
