// AF STUDIO Phase 4.1 — central AI router (pure functions, no network; unit-tested with `deno test`).
// One place decides which provider and model answer a request. Mirrored for the browser-side local decision
// in js/core/ai-router.js (classify()).
//
// Cost rules enforced here:
//  • a paid platform provider is never used as a fallback — only as the first choice of the routing rules;
//  • the user's own keys (BYOK, the user pays) are used in automatic mode only when the user allowed it;
//  • a provider in cooldown (rate limit / exhausted quota reported by the provider) is skipped;
//  • requests that need images are never routed to a text-only model (no silent downgrade).

export type Tier = 'simple' | 'medium' | 'complex';
export const TIERS: Tier[] = ['simple', 'medium', 'complex'];
export type RouteSource = 'platform' | 'byok';
export interface ModelCfg { id: string; enabled?: boolean; tiers?: Tier[]; vision?: boolean; web?: boolean; ctx?: number; price_in?: number | null; price_out?: number | null;
  paid?: boolean; tools?: boolean; image_gen?: boolean; reasoning?: boolean; reasoning_params?: string[]; coder?: boolean; recommended?: boolean }
export interface ProviderCfg {
  id: string; label?: string; kind: 'gemini' | 'openai' | 'anthropic' | 'pollinations'; enabled: boolean; paid: boolean; priority: number;
  models: ModelCfg[]; allow_byok: boolean; monthly_budget_usd?: number; available: boolean; // available = server has the key / URL
}
export interface StatusRow { provider: string; cooldown_until?: string | null }
export interface UserKey { provider: string; model?: string | null; status: string; models?: string[] }
export interface Plan { id: string; daily_requests: number; allow_paid: boolean; allow_byok: boolean; max_tier: Tier }
export interface UserCfg { routing: 'auto' | 'local' | 'platform' | 'byok'; preferred_provider?: string | null; preferred_model?: string | null; allow_fallback: boolean; byok_in_auto: boolean }
export interface Routing { rules: Partial<Record<Tier, string[]>>; allow_fallback: boolean; simple_max_chars: number; complex_min_chars: number; default_provider?: string | null; default_model?: string | null }
export interface Candidate { source: RouteSource; provider: string; kind: 'gemini' | 'openai' | 'anthropic' | 'pollinations'; model: string; paid: boolean; web: boolean; vision: boolean; price_in: number | null; price_out: number | null }
export interface RouteResult { tier: Tier; requested: Tier; downgraded: boolean; candidates: Candidate[]; blocked: string[]; forced?: boolean }
export interface Needs { vision?: boolean; web?: boolean; chars?: number; image_gen?: boolean; tools?: boolean; code?: boolean; noPaid?: boolean }
export interface ModelRef { source?: RouteSource; provider: string; model: string }

const rank = (t: Tier) => TIERS.indexOf(t);
const HEAVY_TYPES = ['code', 'html_component', 'document', 'plan', 'table', 'video_script'];

/** Task complexity from what the request asks for (mirrored in js/core/ai-router.js). */
export function classify(o: { mode: string; outputType?: string | null; message: string; historyChars?: number; images?: number; web?: boolean },
  r: Pick<Routing, 'simple_max_chars' | 'complex_min_chars'> = { simple_max_chars: 280, complex_min_chars: 1800 }): Tier {
  const len = String(o.message || '').length; const hist = o.historyChars || 0;
  if ((o.images || 0) > 0 || ['brief', 'estimate', 'moodboard'].includes(o.mode)) return 'complex';
  if (o.mode === 'create' && HEAVY_TYPES.includes(String(o.outputType))) return 'complex';
  if (len >= r.complex_min_chars || hist > 16000) return 'complex';
  if (o.mode === 'builder_hint') return 'simple';
  if (o.mode === 'chat' && !o.web && len <= r.simple_max_chars && hist <= 4000) return 'simple';
  return 'medium';
}

/** Best enabled model of a provider for the tier (exact tier first, then the next stronger one). */
export function pickModel(p: Pick<ProviderCfg, 'models'>, tier: Tier, need: Needs = {}): ModelCfg | null {
  const ok = (m: ModelCfg) => m && m.id && m.enabled !== false && (!need.vision || m.vision === true) && (!m.ctx || !need.chars || m.ctx * 3 >= need.chars)
    && (need.image_gen ? m.image_gen === true : m.image_gen !== true) && (!need.tools || m.tools !== false) && (!need.noPaid || !m.paid);
  let models = (p.models || []).filter(ok);
  if (need.code) models = [...models].sort((a, b) => Number(!!b.coder) - Number(!!a.coder));
  models = [...models].sort((a, b) => Number(!!b.recommended) - Number(!!a.recommended));
  const has = (m: ModelCfg, t: Tier) => !m.tiers || !m.tiers.length || m.tiers.includes(t);
  for (const t of TIERS.slice(rank(tier))) { const m = models.find((x) => has(x, t)); if (m) return m; }
  return models[0] || null;
}
/** Can a configured model serve these needs? Returns the reason it cannot, or null. */
export function modelProblem(m: ModelCfg | undefined, need: Needs): string | null {
  if (!m || m.enabled === false) return 'model_unavailable';
  if (need.vision && !m.vision) return 'no_vision';
  if (need.image_gen && !m.image_gen) return 'no_image_gen';
  if (need.chars && m.ctx && m.ctx * 3 < need.chars) return 'context_too_small';
  return null;
}
const cand = (source: RouteSource, p: ProviderCfg, m: ModelCfg, paid: boolean): Candidate => ({ source, provider: p.id, kind: p.kind, model: m.id, paid, web: p.kind === 'gemini' && m.web !== false && !m.image_gen,
  vision: !!m.vision, price_in: source === 'platform' ? m.price_in ?? null : null, price_out: source === 'platform' ? m.price_out ?? null : null });

const cooling = (st: StatusRow[], id: string, now: number) => { const s = st.find((x) => x.provider === id); return !!s?.cooldown_until && Date.parse(s.cooldown_until) > now; };

export function planRoute(o: {
  tier: Tier; needs: Needs; forced?: ModelRef | null; prefer?: ModelRef[];
  providers: ProviderCfg[]; statuses?: StatusRow[]; keys?: UserKey[]; plan: Plan; user: UserCfg; routing: Routing; now?: number;
  platformBlocked?: boolean; // daily platform allowance already used up
}): RouteResult {
  const now = o.now ?? Date.now(); const st = o.statuses || []; const blocked: string[] = [];
  const requested = o.tier;
  const tier: Tier = rank(o.tier) > rank(o.plan.max_tier) ? o.plan.max_tier : o.tier;
  const byId = new Map(o.providers.map((p) => [p.id, p]));
  const order = [...new Set([...(o.routing.rules?.[tier] || []).filter((id) => id !== 'local'),
    ...[...o.providers].sort((a, b) => a.priority - b.priority).map((p) => p.id)])];

  // ---- a model chosen by hand is used as is, or the request is refused with the reason (never silently replaced)
  if (o.forced) {
    const p = byId.get(o.forced.provider);
    const why = (code: string): RouteResult => ({ tier, requested, downgraded: tier !== requested, candidates: [], blocked: [o.forced!.provider + ':' + code], forced: true });
    if (!p) return why('model_unavailable');
    if (o.forced.source === 'byok') {
      const k = (o.keys || []).find((x) => x.provider === p.id && x.status === 'ok');
      if (!k || !o.plan.allow_byok || !p.allow_byok) return why('no_key');
      const known = (p.models || []).find((x) => x.id === o.forced!.model);
      if (k.models?.length && !k.models.includes(o.forced.model)) return why('model_unavailable');
      if (o.needs.vision && !(known?.vision || p.kind === 'gemini' || p.kind === 'anthropic')) return why('no_vision');
      if (o.needs.image_gen && !(known?.image_gen)) return why('no_image_gen');
      return { tier, requested, downgraded: false, candidates: [cand('byok', p, known || { id: o.forced.model, vision: p.kind !== 'openai' }, false)], blocked, forced: true };
    }
    const m = (p.models || []).find((x) => x.id === o.forced!.model);
    if (!p.enabled) return why('provider_off');
    if (!p.available) return why('no_key');
    const prob = modelProblem(m, o.needs); if (prob) return why(prob);
    const paidM = p.paid || !!m!.paid;
    if (paidM && !o.plan.allow_paid) return why('plan');
    if (paidM && !(Number(p.monthly_budget_usd) > 0)) return why('no_budget');
    if (cooling(st, p.id, now)) return why('cooldown');
    if (o.platformBlocked) return why('daily_limit');
    return { tier, requested, downgraded: false, candidates: [cand('platform', p, m!, paidM)], blocked, forced: true };
  }

  const platform: Candidate[] = [];
  if (o.user.routing !== 'byok') {
    for (const id of order) {
      const p = byId.get(id); if (!p) continue;
      if (!p.enabled) continue;
      if (!p.available) { blocked.push(id + ':no_key'); continue; }
      const paidOk = o.plan.allow_paid && Number(p.monthly_budget_usd) > 0;
      if (p.paid && !o.plan.allow_paid) { blocked.push(id + ':plan'); continue; }
      if (p.paid && !(Number(p.monthly_budget_usd) > 0)) { blocked.push(id + ':no_budget'); continue; }
      if (cooling(st, id, now)) { blocked.push(id + ':cooldown'); continue; }
      if (o.platformBlocked) { blocked.push(id + ':daily_limit'); continue; }
      const m = pickModel(p, tier, { ...o.needs, noPaid: !paidOk });
      if (!m) { blocked.push(id + (o.needs.image_gen ? ':no_image_gen' : o.needs.vision ? ':no_vision' : ':no_model')); continue; }
      platform.push(cand('platform', p, m, p.paid || !!m.paid));
    }
  }
  const byok: Candidate[] = [];
  const useByok = o.plan.allow_byok && (o.user.routing === 'byok' || (o.user.routing === 'auto' && o.user.byok_in_auto));
  if (useByok) {
    for (const k of o.keys || []) {
      const p = byId.get(k.provider);
      if (!p || !p.allow_byok || k.status !== 'ok') continue;
      let m: ModelCfg | null = k.model ? { ...((p.models || []).find((x) => x.id === k.model) || {}), id: k.model } : pickModel(p, tier, o.needs);
      if (m && modelProblem({ enabled: true, ...m, vision: m.vision ?? (p.kind !== 'openai') }, o.needs)) {
        // the key's default model cannot do it → another model this key can reach (confirmed list of the key)
        const alt = (p.models || []).filter((x) => !k.models?.length || k.models.includes(x.id));
        m = pickModel({ models: alt.map((x) => ({ ...x, enabled: true })) }, tier, o.needs);
      }
      if (!m) { blocked.push('byok:' + k.provider + (o.needs.image_gen ? ':no_image_gen' : o.needs.vision ? ':no_vision' : ':no_model')); continue; }
      byok.push(cand('byok', p, { ...m, vision: m.vision ?? (p.kind !== 'openai') }, false));
    }
  }

  // free platform first, then the user's keys, paid platform only as the very first choice
  const free = platform.filter((c) => !c.paid); const paid = platform.filter((c) => c.paid);
  const paidFirst = paid.length > 0 && (!free.length || order.indexOf(paid[0].provider) < order.indexOf(free[0].provider));
  let list: Candidate[] = o.user.routing === 'byok' ? byok
    : o.user.routing === 'platform' ? [...(paidFirst ? [paid[0]] : []), ...free]
    : [...(paidFirst ? [paid[0]] : []), ...free, ...byok];

  // a specialist's preferred model (and its backup) goes first when it is eligible
  for (const pref of [...(o.prefer || [])].reverse()) {
    let i = list.findIndex((c) => c.provider === pref.provider && c.model === pref.model);
    if (i < 0) {
      const p = byId.get(pref.provider); const m = p?.models.find((x) => x.id === pref.model);
      const base = list.find((c) => c.provider === pref.provider && c.source === 'platform');
      if (p && m && base && !modelProblem(m, o.needs) && !(m.paid && !base.paid && !(o.plan.allow_paid && Number(p.monthly_budget_usd) > 0))) { list = [cand('platform', p, m, p.paid || !!m.paid), ...list]; i = 0; }
    }
    if (i > 0) list = [list[i], ...list.slice(0, i), ...list.slice(i + 1)];
  }
  // the user's preferred provider / model goes first (if it is eligible at all)
  if (!o.prefer?.length && o.user.preferred_provider) {
    const i = list.findIndex((c) => c.provider === o.user.preferred_provider && (!o.user.preferred_model || c.model === o.user.preferred_model));
    const j = i >= 0 ? i : list.findIndex((c) => c.provider === o.user.preferred_provider);
    if (j > 0) list = [list[j], ...list.slice(0, j), ...list.slice(j + 1)];
    if (j >= 0 && o.user.preferred_model && list[0].model !== o.user.preferred_model) {
      const p = byId.get(list[0].provider); const m = (p?.models || []).find((x) => x.id === o.user.preferred_model && x.enabled !== false);
      if (m && !modelProblem(m, o.needs) && !m.paid) list[0] = { ...list[0], model: m.id, vision: !!m.vision, price_in: m.price_in ?? null, price_out: m.price_out ?? null };
    }
  } else if (o.needs.web) {
    const i = list.findIndex((c) => c.web && !c.paid);
    if (i > 0) list = [list[i], ...list.slice(0, i), ...list.slice(i + 1)];
  }
  // no automatic paid fallback: a paid candidate may only be the first one
  list = list.filter((c, i) => !c.paid || i === 0);
  if (!(o.routing.allow_fallback && o.user.allow_fallback)) list = list.slice(0, 1);
  // the same provider+model never twice
  list = list.filter((c, i) => list.findIndex((x) => x.provider === c.provider && x.model === c.model && x.source === c.source) === i);
  return { tier, requested, downgraded: tier !== requested, candidates: list.slice(0, 4), blocked };
}

/** Cost estimate in USD from configured prices (USD per 1M tokens). null = unknown. */
export function estimateCost(c: Pick<Candidate, 'price_in' | 'price_out'>, tokensIn: number, tokensOut: number): number | null {
  if (c.price_in == null && c.price_out == null) return null;
  return Math.round((((c.price_in || 0) * tokensIn + (c.price_out || 0) * tokensOut) / 1e6) * 1e6) / 1e6;
}
/** Upper bound reserved BEFORE a paid call (input estimate from characters, output = max tokens). */
export function reserveAmount(c: Pick<Candidate, 'price_in' | 'price_out'>, inputChars: number, maxTokens: number): number {
  return estimateCost(c, Math.ceil(inputChars / 3), maxTokens) ?? 0;
}
/** Cooldown after a provider error: provider's retry-after, end of the UTC day for an exhausted quota, else 60 s. */
export function cooldownUntil(code: string, retryAfterSec: number | null, now = Date.now()): string | null {
  if (code === 'provider_quota') { const d = new Date(now); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1)).toISOString(); }
  if (code === 'provider_busy') return new Date(now + Math.min(Math.max(retryAfterSec || 60, 5), 3600) * 1000).toISOString();
  if (code === 'provider_auth') return new Date(now + 3600_000).toISOString();
  return null;
}
