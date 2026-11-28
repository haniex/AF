// Deno unit tests of the central AI router. Run: deno test supabase/functions/_shared/
import { assertEquals } from 'jsr:@std/assert@1';
import { classify, planRoute, pickModel, estimateCost, reserveAmount, cooldownUntil, type ProviderCfg, type Plan, type UserCfg, type Routing } from './ai-router.ts';
import { errorCode, maskSecrets, keyLooksValid } from './ai-providers.ts';

const NOW = Date.parse('2026-11-28T12:00:00Z');
const gemini: ProviderCfg = { id: 'gemini', kind: 'gemini', enabled: true, paid: false, priority: 20, allow_byok: true, available: true, models: [{ id: 'g-flash', vision: true, web: true }] };
const groq: ProviderCfg = { id: 'groq', kind: 'openai', enabled: true, paid: false, priority: 10, allow_byok: true, available: true,
  models: [{ id: 'small', tiers: ['simple'] }, { id: 'big', tiers: ['medium', 'complex'] }] };
const paidP: ProviderCfg = { id: 'openai', kind: 'openai', enabled: true, paid: true, priority: 5, allow_byok: true, available: true, monthly_budget_usd: 10, models: [{ id: 'gpt', price_in: 1, price_out: 2 }] };
const FREE: Plan = { id: 'free', daily_requests: 40, allow_paid: false, allow_byok: true, max_tier: 'complex' };
const AUTO: UserCfg = { routing: 'auto', allow_fallback: true, byok_in_auto: false };
const RT: Routing = { rules: { simple: ['local', 'groq', 'gemini'], medium: ['groq', 'gemini'], complex: ['gemini', 'groq'] }, allow_fallback: true, simple_max_chars: 280, complex_min_chars: 1800 };
const base = { needs: {}, providers: [gemini, groq], plan: FREE, user: AUTO, routing: RT, now: NOW };

Deno.test('classify: simple chat, heavy create, images, AF tasks', () => {
  assertEquals(classify({ mode: 'chat', message: 'Привет' }), 'simple');
  assertEquals(classify({ mode: 'chat', message: 'Привет', web: true }), 'medium');
  assertEquals(classify({ mode: 'create', outputType: 'code', message: 'x' }), 'complex');
  assertEquals(classify({ mode: 'chat', message: 'x', images: 1 }), 'complex');
  assertEquals(classify({ mode: 'estimate', message: 'x' }), 'complex');
  assertEquals(classify({ mode: 'chat', message: 'a'.repeat(2000) }), 'complex');
});
Deno.test('router: tier rules decide the order; models are picked per tier', () => {
  assertEquals(planRoute({ ...base, tier: 'simple' }).candidates.map((c) => c.provider + '/' + c.model), ['groq/small', 'gemini/g-flash']);
  assertEquals(planRoute({ ...base, tier: 'complex' }).candidates.map((c) => c.provider + '/' + c.model), ['gemini/g-flash', 'groq/big']);
});
Deno.test('router: images never go to a text-only model', () => {
  const r = planRoute({ ...base, tier: 'complex', needs: { vision: true } });
  assertEquals(r.candidates.map((c) => c.provider), ['gemini']);
  assertEquals(r.blocked.includes('groq:no_vision'), true);
});
Deno.test('router: provider without key, in cooldown or after the daily limit is skipped', () => {
  const r = planRoute({ ...base, tier: 'medium', providers: [{ ...groq, available: false }, gemini], statuses: [{ provider: 'gemini', cooldown_until: new Date(NOW + 60_000).toISOString() }] });
  assertEquals(r.candidates.length, 0);
  assertEquals(r.blocked.sort(), ['gemini:cooldown', 'groq:no_key']);
  assertEquals(planRoute({ ...base, tier: 'medium', platformBlocked: true }).candidates.length, 0);
});
Deno.test('router: paid platform needs plan + budget and is never a fallback', () => {
  assertEquals(planRoute({ ...base, tier: 'medium', providers: [paidP, gemini] }).candidates.map((c) => c.provider), ['gemini'], 'free plan');
  const pro = { ...FREE, allow_paid: true };
  assertEquals(planRoute({ ...base, plan: pro, tier: 'medium', routing: { ...RT, rules: { medium: ['openai', 'gemini'] } }, providers: [paidP, gemini] }).candidates.map((c) => c.provider), ['openai', 'gemini'], 'paid first by rule');
  assertEquals(planRoute({ ...base, plan: pro, tier: 'medium', routing: { ...RT, rules: { medium: ['gemini', 'openai'] } }, providers: [paidP, gemini] }).candidates.map((c) => c.provider), ['gemini'], 'paid never as fallback');
  assertEquals(planRoute({ ...base, plan: pro, tier: 'medium', providers: [{ ...paidP, monthly_budget_usd: 0 }] }).blocked, ['openai:no_budget']);
});
Deno.test('router: BYOK only when chosen or allowed in auto; fallback can be switched off', () => {
  const keys = [{ provider: 'groq', model: 'mine', status: 'ok' }];
  assertEquals(planRoute({ ...base, tier: 'medium', keys }).candidates.some((c) => c.source === 'byok'), false);
  assertEquals(planRoute({ ...base, tier: 'medium', keys, user: { ...AUTO, byok_in_auto: true } }).candidates.at(-1)?.model, 'mine');
  assertEquals(planRoute({ ...base, tier: 'medium', keys, user: { ...AUTO, routing: 'byok' } }).candidates.map((c) => c.source + ':' + c.model), ['byok:mine']);
  assertEquals(planRoute({ ...base, tier: 'medium', user: { ...AUTO, allow_fallback: false } }).candidates.length, 1);
  assertEquals(planRoute({ ...base, tier: 'medium', user: { ...AUTO, preferred_provider: 'gemini' } }).candidates[0].provider, 'gemini');
});
Deno.test('router: plan max tier is reported as a downgrade', () => {
  const r = planRoute({ ...base, tier: 'complex', plan: { ...FREE, max_tier: 'medium' } });
  assertEquals([r.tier, r.requested, r.downgraded], ['medium', 'complex', true]);
});
Deno.test('costs, cooldowns, provider errors, masking', () => {
  assertEquals(estimateCost({ price_in: null, price_out: null }, 1000, 1000), null);
  assertEquals(estimateCost({ price_in: 1, price_out: 2 }, 1_000_000, 500_000), 2);
  assertEquals(reserveAmount({ price_in: 1, price_out: 2 }, 3000, 1000) > 0, true);
  assertEquals(cooldownUntil('provider_quota', null, NOW), '2026-11-29T00:00:00.000Z');
  assertEquals(cooldownUntil('provider_busy', 30, NOW), new Date(NOW + 30_000).toISOString());
  assertEquals(cooldownUntil('provider_error', null, NOW), null);
  assertEquals(errorCode(429, 'You exceeded your current quota'), 'provider_quota');
  assertEquals(errorCode(429, 'Rate limit reached, try again'), 'provider_busy');
  assertEquals(errorCode(401, ''), 'provider_auth');
  assertEquals(maskSecrets('bad key gsk_abcdefghijklmnopqrstu used').includes('gsk_a'), false);
  assertEquals(keyLooksValid('groq', 'gsk_' + 'a'.repeat(40)), true);
  assertEquals(keyLooksValid('openai', 'not a key'), false);
  assertEquals(pickModel(groq, 'simple')?.id, 'small');
});
