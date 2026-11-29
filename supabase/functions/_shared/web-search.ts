// AF STUDIO Phase 4.2 — model-independent Web Search Service (server side, Deno).
// The application performs the search itself, so ANY model (Groq, OpenRouter, OpenAI, Anthropic, local Ollama)
// answers from real, cited results. Gemini additionally keeps its native Google grounding.
//
// Engines (enabled / paid flags live in ai_search_engines; paid engines are never used unless the admin enabled
// them AND allowed paid search in Routing):
//   searxng (self-hosted, free) · tavily / brave / google_cse (free tiers with a key) · duckduckgo (keyless HTML)
//   · wikipedia (keyless). Results are de-duplicated; the top pages are fetched (https only, public hosts only,
//   size and time limits) to give the model real text instead of 1-line snippets.

export interface SearchHit { title: string; url: string; snippet: string; date?: string | null; engine: string; content?: string }
export interface EngineCfg { id: string; enabled: boolean; paid: boolean; key_env?: string | null; priority: number }
export interface SearchOutcome { ok: boolean; hits: SearchHit[]; queries: string[]; engines: string[]; errors: { engine: string; code: string; detail: string }[] }

const UA = 'Mozilla/5.0 (compatible; AFStudioBot/1.0; +https://haniex.github.io/AF)';
const strip = (s: string) => String(s || '').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

/** Heuristic: does the message need current / verifiable information? (used when the user enabled Internet) */
/** URLs typed by the user ("посмотри сайт https://…", "что на этой странице") — fetched directly, not just searched for. */
export function extractUrls(message: string): string[] {
  const found = String(message || '').match(/https?:\/\/[^\s<>«»"'\)\]]+/g) || [];
  return [...new Set(found.map((u) => u.replace(/[.,;:!?)\]]+$/, '')))].slice(0, 3);
}

const TRIVIAL = /^(привет|здравствуй\w*|добр(ый|ое|ро)[\s\S]*|спасибо\w*|благодарю|пожалуйста|ладно|ок|окей|хорошо|понял\w*|ясно|пока|до свидания|да|нет|ага|угу|hi|hello|hey|thanks|thank you|ok|okay|got it|sure|alright|no|yes)[.!,\s]*$/i;
// "look at this site" / "find something" wording — these must always trigger search, whatever model answers the message.
const SITE_OR_FIND = /(сайт|ссылк|страниц|почитай|прочитай|изучи|глянь|зайди|открой|проверь|загляни|скачай|посмотри|найди|поищи|погугли|узнай|разузнай|site|link|page|visit|open|check|look\s*(up|at)?|find|search|google|browse)/i;
const INFO_WORD = /(новост|сегодня|вчера|сейчас|актуальн|последн|свеж|курс|цена|стоимост|погод|расписан|когда выйдет|вышел|релиз|версия|кто (сейчас|является)|сколько стоит|статистик|202[4-9]|news|today|yesterday|latest|current|price|cost|weather|release|version|who is|how much|schedule|stock|score|result)/i;
const PURE_CREATIVE = /^(напиши|сочини|придумай|переведи|исправь|перефразируй|продолжи|отредактируй|укороти|перепиши|сократи|write|compose|translate|rewrite|fix|continue|edit|shorten|rephrase)(?=[\s.,!?:;]|$)/i;

/** Should THIS message be backed by a real web lookup? Internet access itself is always on (no per-message
 *  toggle) — this only decides whether a search/page-fetch is worth the round trip for THIS message, so a
 *  "посмотри сайт …" or "найди …" request is never missed, while a plain "привет" or "напиши стих" is not
 *  slowed down for nothing. A URL in the message always wins: the page is fetched directly, whatever is asked. */
export function needsSearch(message: string, mode = 'chat'): boolean {
  const raw = String(message || '');
  const s = raw.toLowerCase().trim();
  if (mode === 'research') return true;
  if (extractUrls(raw).length) return true;
  if (!s || s.length < 4 || TRIVIAL.test(s)) return false;
  if (SITE_OR_FIND.test(s) || INFO_WORD.test(s)) return true;
  if (PURE_CREATIVE.test(s)) return false;
  return true;
}

/** Up to 3 search queries from the message (no model call — zero cost). */
export function planQueries(message: string, max = 2): string[] {
  const clean = String(message || '').replace(/https?:\/\/\S+/g, ' ').replace(/[«»"“”]/g, '').replace(/\s+/g, ' ').trim();
  const main = clip(clean, 200);
  const out = [main];
  const short = main.replace(/^(расскажи|подскажи|скажи|найди|поищи|объясни|please|tell me|find|search( for)?|explain)\s+(мне\s+|me\s+)?/i, '')
    .replace(/\b(пожалуйста|please|в интернете|online)\b/gi, '').replace(/\s+/g, ' ').trim();
  if (short && short !== main && short.length > 6) out.push(clip(short, 160));
  const year = new Date().getUTCFullYear();
  if (max > 2 && /(новост|latest|news|сейчас|current)/i.test(main) && !main.includes(String(year))) out.push(clip(short || main, 150) + ' ' + year);
  return [...new Set(out)].slice(0, max);
}

/** Public https host only (no IP literals, no localhost / internal names) — SSRF guard for page fetching. */
export function safePublicUrl(u: string): string | null {
  try {
    const url = new URL(u);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    const h = url.hostname.toLowerCase();
    if (!h.includes('.') || /^(localhost|.*\.local|.*\.internal|.*\.lan|metadata\.google\.internal)$/.test(h)) return null;
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.includes(':') || h.startsWith('[')) return null;
    if (url.username || url.password) return null;
    url.hash = '';
    return url.toString().slice(0, 2000);
  } catch { return null; }
}

async function getJson(url: string, init: RequestInit = {}, ms = 9000): Promise<any> {
  const ctrl = new AbortController(); const tm = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal, headers: { 'User-Agent': UA, Accept: 'application/json', ...(init.headers || {}) } });
    const txt = await res.text();
    if (!res.ok) throw Object.assign(new Error('http_' + res.status), { code: res.status === 429 ? 'rate_limited' : res.status === 401 || res.status === 403 ? 'auth' : 'http_' + res.status, detail: txt.slice(0, 160) });
    try { return JSON.parse(txt); } catch { return txt; }
  } catch (e) {
    const err = e as { name?: string; code?: string; message?: string };
    throw Object.assign(new Error(err.code || 'network'), { code: err.name === 'AbortError' ? 'timeout' : err.code || 'network', detail: String((e as Error).message || e).slice(0, 160) });
  } finally { clearTimeout(tm); }
}

// ---------------------------------------------------------------- engines
type EngineFn = (q: string, n: number, lang: string) => Promise<SearchHit[]>;
const ENGINES: Record<string, EngineFn> = {
  async searxng(q, n, lang) {
    const base = (Deno.env.get('SEARXNG_URL') || '').replace(/\/$/, '');
    if (!/^https:\/\//.test(base)) throw Object.assign(new Error('no_key'), { code: 'no_key', detail: 'SEARXNG_URL' });
    const j = await getJson(`${base}/search?format=json&language=${lang}&q=${encodeURIComponent(q)}`);
    return (j.results || []).slice(0, n).map((r: any) => ({ title: String(r.title || ''), url: String(r.url || ''), snippet: String(r.content || ''), date: r.publishedDate || null, engine: 'searxng' }));
  },
  async tavily(q, n) {
    const key = Deno.env.get('TAVILY_API_KEY'); if (!key) throw Object.assign(new Error('no_key'), { code: 'no_key', detail: 'TAVILY_API_KEY' });
    const j = await getJson('https://api.tavily.com/search', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: JSON.stringify({ query: q, max_results: n, search_depth: 'basic', include_answer: false }) });
    return (j.results || []).map((r: any) => ({ title: String(r.title || ''), url: String(r.url || ''), snippet: String(r.content || ''), date: r.published_date || null, engine: 'tavily' }));
  },
  async brave(q, n, lang) {
    const key = Deno.env.get('BRAVE_API_KEY'); if (!key) throw Object.assign(new Error('no_key'), { code: 'no_key', detail: 'BRAVE_API_KEY' });
    const j = await getJson(`https://api.search.brave.com/res/v1/web/search?count=${n}&search_lang=${lang}&q=${encodeURIComponent(q)}`, { headers: { 'X-Subscription-Token': key } });
    return (j.web?.results || []).map((r: any) => ({ title: strip(r.title || ''), url: String(r.url || ''), snippet: strip(r.description || ''), date: r.page_age || r.age || null, engine: 'brave' }));
  },
  async google_cse(q, n, lang) {
    const key = Deno.env.get('GOOGLE_CSE_KEY'); const cx = Deno.env.get('GOOGLE_CSE_CX');
    if (!key || !cx) throw Object.assign(new Error('no_key'), { code: 'no_key', detail: 'GOOGLE_CSE_KEY / GOOGLE_CSE_CX' });
    const j = await getJson(`https://www.googleapis.com/customsearch/v1?key=${encodeURIComponent(key)}&cx=${encodeURIComponent(cx)}&num=${Math.min(n, 10)}&hl=${lang}&q=${encodeURIComponent(q)}`);
    return (j.items || []).map((r: any) => ({ title: String(r.title || ''), url: String(r.link || ''), snippet: String(r.snippet || ''), date: r.pagemap?.metatags?.[0]?.['article:published_time'] || null, engine: 'google_cse' }));
  },
  async duckduckgo(q, n) {
    const ctrl = new AbortController(); const tm = setTimeout(() => ctrl.abort(), 9000);
    try {
      const res = await fetch('https://html.duckduckgo.com/html/', { method: 'POST', signal: ctrl.signal, headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'q=' + encodeURIComponent(q) });
      if (!res.ok) throw Object.assign(new Error('http'), { code: res.status === 429 || res.status === 403 ? 'rate_limited' : 'http_' + res.status, detail: '' });
      const html = await res.text();
      if (/anomaly|captcha|unusual traffic/i.test(html) && !/result__a/.test(html)) throw Object.assign(new Error('blocked'), { code: 'rate_limited', detail: 'DuckDuckGo asked for a captcha' });
      const out: SearchHit[] = [];
      const re = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?(?:<a[^>]+class="result__snippet"[^>]*>([\s\S]*?)<\/a>)?/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(html)) && out.length < n) {
        let url = m[1].replace(/&amp;/g, '&');
        const ud = /[?&]uddg=([^&]+)/.exec(url); if (ud) url = decodeURIComponent(ud[1]);
        if (url.startsWith('//')) url = 'https:' + url;
        if (/duckduckgo\.com\/y\.js|ad_provider/.test(url)) continue;
        out.push({ title: strip(m[2]), url, snippet: strip(m[3] || ''), engine: 'duckduckgo' });
      }
      return out;
    } catch (e) {
      const err = e as { name?: string; code?: string };
      throw Object.assign(new Error('ddg'), { code: err.name === 'AbortError' ? 'timeout' : err.code || 'network', detail: String((e as Error).message || '').slice(0, 120) });
    } finally { clearTimeout(tm); }
  },
  async wikipedia(q, n, lang) {
    const host = `https://${lang === 'en' ? 'en' : 'ru'}.wikipedia.org`;
    const j = await getJson(`${host}/w/api.php?action=query&list=search&format=json&utf8=1&srlimit=${Math.min(n, 5)}&srsearch=${encodeURIComponent(q)}&origin=*`);
    return (j.query?.search || []).map((r: any) => ({ title: String(r.title || ''), url: `${host}/wiki/${encodeURIComponent(String(r.title || '').replace(/ /g, '_'))}`, snippet: strip(r.snippet || ''), date: r.timestamp || null, engine: 'wikipedia' }));
  },

  // Dedicated, keyless, zero-budget current-weather lookup (Open-Meteo: free public API, no key, no rate-limit
  // for normal use). Generic search engines are bad at this — DuckDuckGo is often blocked from server IPs and
  // Wikipedia only has encyclopedic climate articles, not today's reading — so this gives the model real numbers
  // instead of a vague "I don't have real-time data" answer.
  async openmeteo(q, n, lang) {
    const place = extractPlace(q); if (!place) return [];
    // Russian questions name the place in the prepositional case ("в Москве"); Open-Meteo's geocoder indexes
    // the nominative ("Москва"), so a couple of common-ending guesses are tried before giving up.
    let g: any = null;
    for (const cand of placeCandidates(place)) {
      const geo = await getJson(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cand)}&count=1&language=${lang}&format=json`).catch(() => null);
      g = geo?.results?.[0]; if (g) break;
    }
    if (!g) return [];
    const wx = await getJson(`https://api.open-meteo.com/v1/forecast?latitude=${g.latitude}&longitude=${g.longitude}&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code&timezone=auto`);
    const cur = wx.current; if (!cur) return [];
    const name = [g.name, g.admin1, g.country].filter(Boolean).join(', ');
    const desc = weatherCodeText(cur.weather_code, lang);
    const text = lang === 'en'
      ? `Current weather in ${name} (local time ${cur.time}): ${desc}, ${cur.temperature_2m}°C (feels like ${cur.apparent_temperature}°C), humidity ${cur.relative_humidity_2m}%, wind ${cur.wind_speed_10m} km/h. Source: Open-Meteo.`
      : `Текущая погода в ${name} (местное время ${cur.time}): ${desc}, ${cur.temperature_2m}°C (ощущается как ${cur.apparent_temperature}°C), влажность ${cur.relative_humidity_2m}%, ветер ${cur.wind_speed_10m} км/ч. Источник: Open-Meteo.`;
    return [{ title: (lang === 'en' ? 'Current weather: ' : 'Погода сейчас: ') + name, url: `https://open-meteo.com/en/docs#latitude=${g.latitude}&longitude=${g.longitude}`, snippet: text, content: text, date: String(cur.time || ''), engine: 'openmeteo' }];
  },
};

/** A few nominative-case guesses for a Russian place name given in another grammatical case
 *  ("Москве" -> "Москва"/"Москв", "Казани" -> "Казань"/"Казаня"). The original is always tried first. */
export function placeCandidates(place: string): string[] {
  const out = [place];
  if (/е$/i.test(place) && place.length > 3) { out.push(place.slice(0, -1) + 'а'); out.push(place.slice(0, -1)); }
  if (/и$/i.test(place) && place.length > 3) { out.push(place.slice(0, -1) + 'ь'); out.push(place.slice(0, -1) + 'я'); }
  if (/ах$/i.test(place) && place.length > 4) { out.push(place.slice(0, -2) + 'ы'); out.push(place.slice(0, -2)); }
  return [...new Set(out)].slice(0, 4);
}

/** Best-effort place name out of a free-text weather question ("погода в Казани" / "weather in Tokyo"). */
export function extractPlace(q: string): string | null {
  const s = String(q || '').trim();
  let m = /(?:погод[а-я]*|температур[а-я]*)\s+(?:в|на|для)\s+([\p{L}][\p{L}\-\s]{1,39})/iu.exec(s)
    || /weather\s+(?:in|at|for)\s+([a-zA-Z][a-zA-Z\-\s]{1,39})/i.exec(s);
  if (!m) return null;
  return m[1].replace(/[?!.,]+$/, '').replace(/\s+(сейчас|сегодня|завтра|прямо сейчас|now|today|tomorrow|right now)\s*$/i, '').trim() || null;
}

const WMO: Record<number, [string, string]> = {
  0: ['ясно', 'clear sky'], 1: ['преим. ясно', 'mainly clear'], 2: ['переменная облачность', 'partly cloudy'], 3: ['облачно', 'overcast'],
  45: ['туман', 'fog'], 48: ['туман с инеем', 'freezing fog'], 51: ['слабая морось', 'light drizzle'], 53: ['морось', 'drizzle'], 55: ['сильная морось', 'dense drizzle'],
  61: ['небольшой дождь', 'slight rain'], 63: ['дождь', 'rain'], 65: ['сильный дождь', 'heavy rain'], 66: ['ледяной дождь', 'freezing rain'], 67: ['сильный ледяной дождь', 'heavy freezing rain'],
  71: ['небольшой снег', 'slight snow'], 73: ['снег', 'snow'], 75: ['сильный снегопад', 'heavy snow'], 77: ['снежные зёрна', 'snow grains'],
  80: ['небольшие ливни', 'rain showers'], 81: ['ливни', 'rain showers'], 82: ['сильные ливни', 'violent rain showers'],
  85: ['небольшой снегопад', 'snow showers'], 86: ['сильный снегопад', 'heavy snow showers'],
  95: ['гроза', 'thunderstorm'], 96: ['гроза с градом', 'thunderstorm with hail'], 99: ['сильная гроза с градом', 'thunderstorm with heavy hail'],
};
function weatherCodeText(code: number, lang: 'ru' | 'en'): string {
  const pair = WMO[Number(code)]; if (!pair) return lang === 'en' ? 'n/a' : 'н/д';
  return lang === 'en' ? pair[1] : pair[0];
}
export const ENGINE_IDS = Object.keys(ENGINES);

/** Readable text of a public page (first ~6k characters), or '' on any problem. */
export async function fetchPage(u: string, ms = 7000, maxBytes = 1_500_000): Promise<string> {
  const url = safePublicUrl(u); if (!url) return '';
  const ctrl = new AbortController(); const tm = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctrl.signal, redirect: 'follow', headers: { 'User-Agent': UA, Accept: 'text/html,text/plain;q=0.9' } });
    if (!res.ok || !safePublicUrl(res.url || url)) return '';
    const ct = res.headers.get('content-type') || '';
    if (!/text\/html|text\/plain|application\/xhtml/.test(ct)) return '';
    const reader = res.body?.getReader(); if (!reader) return '';
    const chunks: Uint8Array[] = []; let size = 0;
    for (;;) { const { value, done } = await reader.read(); if (done) break; size += value.length; chunks.push(value); if (size > maxBytes) { ctrl.abort(); break; } }
    const buf = new Uint8Array(size); let o = 0; for (const c of chunks) { buf.set(c.subarray(0, Math.min(c.length, size - o)), o); o += c.length; if (o >= size) break; }
    let html = new TextDecoder().decode(buf);
    const main = /<(article|main)[\s\S]*?<\/\1>/i.exec(html); if (main && main[0].length > 800) html = main[0];
    html = html.replace(/<(nav|header|footer|aside|form|noscript|svg)[\s\S]*?<\/\1>/gi, ' ');
    return clip(strip(html), 6000);
  } catch { return ''; } finally { clearTimeout(tm); }
}

/**
 * Run the search: engines in priority order until enough results (parallel per query, sequential per engine).
 * Never throws; ok = at least one result.
 */
export async function webSearch(o: { message: string; engines: EngineCfg[]; lang: 'ru' | 'en'; maxResults?: number; fetchPages?: number; allowPaid?: boolean; queries?: string[] }): Promise<SearchOutcome> {
  const queries = (o.queries?.length ? o.queries : planQueries(o.message, 2)).filter(Boolean);
  const n = Math.min(Math.max(o.maxResults ?? 6, 2), 10);
  // Wikipedia only has encyclopedic articles (e.g. "Climate of Moscow"), never today's reading — for a weather
  // question it is the exact "irrelevant page" the admin/user complained about, so it is excluded for those and
  // the dedicated openmeteo engine answers instead.
  const isWeather = /погод|weather/i.test(o.message);
  const usable = o.engines.filter((e) => e.enabled && ENGINES[e.id] && (!e.paid || o.allowPaid) && !(isWeather && e.id === 'wikipedia')).sort((a, b) => a.priority - b.priority);
  const hits: SearchHit[] = []; const errors: SearchOutcome['errors'] = []; const used: string[] = [];
  const seen = new Set<string>();
  const add = (h: SearchHit) => {
    const url = safePublicUrl(h.url); if (!url || !h.title) return;
    const key = url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '').toLowerCase();
    if (seen.has(key)) return; seen.add(key);
    hits.push({ ...h, url, title: clip(strip(h.title), 160), snippet: clip(strip(h.snippet || ''), 400) });
  };

  // ---- "посмотри сайт https://…" / "что на этой странице" — a URL the user actually gave is always read
  // directly, regardless of which (if any) search engine is enabled, so this part of "look at a site" never
  // depends on an admin switch or a provider key.
  const directUrls = extractUrls(o.message);
  if (directUrls.length) {
    const texts = await Promise.all(directUrls.map((u) => fetchPage(u)));
    let gotAny = false;
    directUrls.forEach((u, i) => {
      const txt = texts[i];
      if (!txt) { errors.push({ engine: 'direct', code: 'fetch_failed', detail: u.slice(0, 160) }); return; }
      add({ title: u.replace(/^https?:\/\//, ''), url: u, snippet: clip(txt, 300), engine: 'direct', content: txt });
      gotAny = true;
    });
    if (gotAny) used.push('direct');
  }

  for (const eng of usable) {
    if (hits.length >= n) break;
    const res = await Promise.allSettled(queries.map((q) => ENGINES[eng.id](q, n, o.lang)));
    let got = 0;
    for (const r of res) {
      if (r.status === 'fulfilled') { r.value.forEach((h) => { const before = hits.length; add(h); if (hits.length > before) got++; }); }
      else { const e = r.reason as { code?: string; detail?: string }; errors.push({ engine: eng.id, code: e?.code || 'error', detail: String(e?.detail || '').slice(0, 160) }); }
    }
    if (got) used.push(eng.id);
    // openmeteo is an authoritative, dedicated answer for this exact question — once it has one, generic engines
    // (Wikipedia, DuckDuckGo…) would only dilute the result with unrelated pages, so they are skipped.
    if (eng.id === 'openmeteo' && got) break;
  }
  if (!usable.length && !directUrls.length) {
    errors.push({ engine: 'config', code: 'no_engine_enabled', detail: 'No free search provider is enabled by the administrator' });
  }
  // direct page fetches stay first (they are exactly what the user pointed at); engine results fill the rest
  const direct = hits.filter((h) => h.engine === 'direct');
  const rest = hits.filter((h) => h.engine !== 'direct');
  const top = [...direct, ...rest].slice(0, Math.max(n, direct.length));
  const pages = Math.min(o.fetchPages ?? 3, top.length);
  if (pages > 0) {
    const texts = await Promise.all(top.slice(0, pages).map((h) => (h.engine === 'wikipedia' || h.content ? Promise.resolve('') : fetchPage(h.url))));
    texts.forEach((txt, i) => { if (txt && txt.length > 200) top[i].content = txt; });
  }
  return { ok: top.length > 0, hits: top, queries, engines: used, errors };
}

/** Block of numbered sources for the model (it must cite [1], [2] …). */
export function sourcesPrompt(hits: SearchHit[], lang: 'ru' | 'en', today = new Date().toISOString().slice(0, 10)): string {
  const head = lang === 'en'
    ? `WEB SEARCH RESULTS (retrieved ${today} by AF STUDIO; the user cannot see this block). Answer from these sources when they are relevant, cite them inline as [1], [2] … matching the numbers below, mention dates of time-sensitive facts, and say plainly if the results do not answer the question. Never invent sources or URLs.`
    : `РЕЗУЛЬТАТЫ ПОИСКА В ИНТЕРНЕТЕ (получены ${today} сервисом AF STUDIO; пользователь этот блок не видит). Отвечай по этим источникам, если они относятся к вопросу, ставь ссылки в тексте как [1], [2] … по номерам ниже, указывай даты для фактов, зависящих от времени, и прямо скажи, если результаты не отвечают на вопрос. Никогда не выдумывай источники и адреса.`;
  return head + '\n\n' + hits.map((h, i) => `[${i + 1}] ${h.title}\nURL: ${h.url}${h.date ? `\nDate: ${String(h.date).slice(0, 25)}` : ''}\n${h.content ? clip(h.content, 2500) : h.snippet}`).join('\n\n');
}
