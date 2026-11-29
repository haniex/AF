// AF STUDIO — unit tests for pure logic. Run: `node --test tests/` (Node 18+). No dependencies.
import { test } from 'node:test';
import assert from 'node:assert/strict';

// Minimal browser stubs (i18n reads localStorage/document at import time)
const store = {};
globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
globalThis.document = { documentElement: { lang: 'ru' }, querySelector: () => null, querySelectorAll: () => [] };
globalThis.window = { matchMedia: () => ({ matches: false }) };

const { html, raw, md, projectNo, initials } = await import('../js/core/ui.js');
const { t, setLang, DICT } = await import('../js/core/i18n.js');
const { estimate } = await import('../js/core/pricing.js');
const { authErrorKey } = await import('../js/core/errors.js');
const P = await import('../js/core/preferences.js');
const U = await import('../js/core/ai-usage.js');
const S = await import('../js/components/settings-index.js');
const A = await import('../js/core/alerts.js');
const R = await import('../js/core/ai-render.js');
const C = await import('../js/core/ai-chat-utils.js');
const MOB = await import('../js/core/mobile.js');
const W = await import('../js/data/works.js');
const WS = await import('../js/core/workspace.js');
const SU = await import('../js/core/search-utils.js');
const { readFileSync, readdirSync, statSync } = await import('node:fs');
const { join, dirname } = await import('node:path');
const { fileURLToPath } = await import('node:url');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

test('html`` escapes interpolated values (XSS)', () => {
  const evil = '<img src=x onerror=alert(1)>"\'`';
  const out = String(html`<p title="${evil}">${evil}</p>`);
  assert.ok(!out.includes('<img'));
  assert.ok(out.includes('&lt;img'));
  assert.equal(String(html`${raw('<b>x</b>')}`), '<b>x</b>');
});

test('md() renders a safe Markdown subset', () => {
  const out = String(md('**b** *i*\n- a\n- b\n[l](https://ex.com) `c`'));
  assert.ok(out.includes('<strong>b</strong>') && out.includes('<ul><li>a</li><li>b</li></ul>') && out.includes('<code>c</code>'));
  const bad = String(md('<script>x</script> [x](javascript:alert(1))'));
  assert.ok(!bad.includes('<script') && !bad.includes('href="javascript'));
});

test('RU and EN dictionaries have identical structure', () => {
  const flat = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' && !Array.isArray(v) ? flat(v, p + k + '.') : [p + k]));
  assert.deepEqual(flat(DICT.ru).sort(), flat(DICT.en).sort());
  setLang('en'); assert.equal(t('nav.overview'), 'Overview'); setLang('ru'); assert.equal(t('nav.overview'), 'Обзор');
});

test('auth errors are mapped to friendly keys, never raw text', () => {
  assert.equal(authErrorKey({ code: 'invalid_credentials' }), 'errors.invalid_credentials');
  assert.equal(authErrorKey({ message: 'User already registered' }), 'errors.user_already_exists');
  assert.equal(authErrorKey({ status: 429 }), 'errors.rate_limited');
  assert.equal(authErrorKey({ code: 'otp_expired' }), 'errors.link_expired');
  assert.equal(authErrorKey({ message: 'Failed to fetch' }), 'errors.network');
  assert.equal(authErrorKey({ message: 'internal db error' }), 'errors.generic');
});

test('estimate() reproduces the FAQ anchors', () => {
  const cat = { base_min: 15000, base_max: 25000, included_angles: 3, per_angle: 3000, per_object: 5000, anim_per_sec: 2000, days_min: 3, days_max: 10, currency: 'RUB' };
  const F = [
    { id: 'cx', multiplier: 1, time_mult: 1, addon: 0 }, { id: 'dt', multiplier: 1, time_mult: 1, addon: 0 },
    { id: 'ur', multiplier: 1, time_mult: 1, addon: 0 }, { id: 'rush', multiplier: 1.3, multiplier_max: 1.5, time_mult: 0.6, addon: 0 },
  ];
  const base = estimate(cat, F, { complexity: 'cx', detail: 'dt', urgency: 'ur', objects: 1, angles: 3, animation: 0, extras: [] });
  assert.deepEqual([base.min, base.max, base.daysMin, base.daysMax], [15000, 25000, 3, 10]);
  const rush = estimate(cat, F, { complexity: 'cx', detail: 'dt', urgency: 'rush', objects: 1, angles: 3, animation: 0, extras: [] });
  assert.deepEqual([rush.min, rush.max], [19500, 37500]); // +30% … +50%
});

test('formatters', () => {
  assert.equal(projectNo(42), 'AF-00042');
  assert.equal(initials('Анна Смирнова'), 'АС');
});


// =====================================================================
// AF STUDIO 3.0 — preferences, quota, settings search, alerts, i18n
// =====================================================================
const flatKeys = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' && !Array.isArray(v) ? flatKeys(v, p + k + '.') : [p + k]));

test('preferences: defaults satisfy their own allowlist (client mirror of af_pref_spec)', () => {
  for (const cat of P.CATEGORIES) {
    assert.deepEqual(Object.keys(P.DEFAULT_PREFERENCES[cat]).sort(), Object.keys(P.SPEC[cat]).sort(), cat);
    for (const [k, v] of Object.entries(P.DEFAULT_PREFERENCES[cat])) assert.ok(P.validValue(P.SPEC[cat][k], v), `${cat}.${k}`);
  }
  assert.equal(P.DEFAULT_PREFERENCES.notifications.ai.in_app, false);
  assert.equal(P.DEFAULT_PREFERENCES.notifications.platform_news.email, false);
  assert.equal(P.DEFAULT_PREFERENCES.notifications.messages.email, true);
  assert.equal(P.DEFAULT_PREFERENCES.ai.use_project_context, false);
});

test('preferences: SQL spec/defaults in the migration match the JS module', () => {
  const sql = readFileSync(join(ROOT, 'supabase/migrations/20261126000001_user_preferences.sql'), 'utf8');
  const grab = (fn) => JSON.parse(sql.split(`function public.${fn}()`)[1].split("$$")[1].trim().replace(/^select\s+'/, '').replace(/'::jsonb$/, ''));
  const spec = grab('af_pref_spec'); const defs = grab('af_pref_defaults');
  for (const cat of P.CATEGORIES) {
    assert.deepEqual(Object.keys(spec[cat]).sort(), Object.keys(P.SPEC[cat]).sort(), 'spec ' + cat);
    for (const k of Object.keys(spec[cat])) assert.deepEqual(spec[cat][k], P.SPEC[cat][k], `spec ${cat}.${k}`);
    assert.deepEqual(defs[cat], JSON.parse(JSON.stringify(P.DEFAULT_PREFERENCES[cat])), 'defaults ' + cat);
  }
});

test('preferences: validatePatch rejects unknown categories, keys and values', () => {
  assert.equal(P.validatePatch('security', { role: 'admin' }).error, 'unknown_category');
  assert.equal(P.validatePatch('appearance', { role: 'admin' }).error, 'unknown_key');
  assert.equal(P.validatePatch('appearance', { is_admin: true }).error, 'unknown_key');
  assert.equal(P.validatePatch('appearance', { text_scale: 150 }).error, 'invalid_value');
  assert.equal(P.validatePatch('appearance', { text_scale: '110' }).error, 'invalid_value');
  assert.equal(P.validatePatch('appearance', { density: 'tiny' }).error, 'invalid_value');
  assert.equal(P.validatePatch('ai', { save_history: 'yes' }).error, 'invalid_value');
  assert.equal(P.validatePatch('notifications', { messages: { push: true } }).error, 'invalid_value');
  assert.equal(P.validatePatch('notifications', { quiet_from: '25:00' }).error, 'invalid_value');
  assert.equal(P.validatePatch('notifications', { quiet_tz: 'Europe/Moscow; drop table' }).error, 'invalid_value');
  assert.equal(P.validatePatch('ai', {}).error, 'empty_patch');
  assert.ok(P.validatePatch('appearance', { text_scale: 120, accent: 'bronze' }).ok);
  assert.ok(P.validatePatch('notifications', { messages: { email: false }, quiet_tz: 'America/Argentina/Buenos_Aires' }).ok);
});

test('preferences: normalize drops garbage and merges channels one level deep', () => {
  const n = P.normalizePreferences({ appearance: { text_scale: 999, density: 'compact', evil: 1 }, notifications: { messages: { email: false } }, unknown: {} });
  assert.equal(n.appearance.text_scale, 100);
  assert.equal(n.appearance.density, 'compact');
  assert.ok(!('evil' in n.appearance) && !('unknown' in n));
  assert.deepEqual(n.notifications.messages, { in_app: true, email: false });
  const m = P.mergePatch(n, 'notifications', { messages: { in_app: false } });
  assert.deepEqual(m.notifications.messages, { in_app: false, email: false });
  assert.deepEqual(n.notifications.messages, { in_app: true, email: false }, 'mergePatch does not mutate');
});

function fakeServer() {
  const db = {}; let clock = 1;
  const row = (uid) => (db[uid] ||= { data: {}, updated_at: `2026-11-26T00:00:00.00000${clock}Z` });
  const view = (uid) => ({ ...P.normalizePreferences(row(uid).data), updated_at: row(uid).updated_at });
  return {
    db, uid: 'u1', fail: null, calls: [],
    async rpc(name, args) {
      this.calls.push([name, args]);
      if (this.fail) { const e = this.fail; this.fail = null; return { data: null, error: e }; }
      const r = row(this.uid);
      if (name === 'get_my_preferences') return { data: view(this.uid), error: null };
      if (name === 'save_my_preferences') {
        if (args.p_expected && args.p_expected < r.updated_at) return { data: null, error: { message: 'pref_conflict' } };
        const v = P.validatePatch(args.p_category, args.p_patch); if (!v.ok) return { data: null, error: { message: v.error } };
        const merged = P.mergePatch(P.normalizePreferences(r.data), args.p_category, args.p_patch);
        r.data[args.p_category] = merged[args.p_category]; clock++; r.updated_at = `2026-11-26T00:00:00.00000${clock}Z`;
        return { data: view(this.uid), error: null };
      }
      if (name === 'reset_my_preferences') { r.data[args.p_category] = {}; clock++; r.updated_at = `2026-11-26T00:00:00.00000${clock}Z`; return { data: view(this.uid), error: null }; }
      return { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } };
    },
  };
}

test('preferences: load → partial save → reset one category → reload', async () => {
  const srv = fakeServer(); P.__setRpc((n, a) => srv.rpc(n, a));
  P.clearPreferences();
  await P.loadPreferences('u1');
  assert.equal(P.preferencesState().loaded, true);
  await P.savePreferences('appearance', { density: 'compact' });
  await P.savePreferences('workspace', { page_size: 48 });
  assert.equal(P.getPreferences().appearance.density, 'compact');
  assert.equal(P.getPreferences().appearance.text_scale, 100, 'other keys untouched');
  await P.resetPreferences('appearance');
  assert.equal(P.getPreferences().appearance.density, 'comfortable');
  assert.equal(P.getPreferences().workspace.page_size, 48, 'reset of one category keeps the others');
  P.clearPreferences(); await P.loadPreferences('u1'); // "after reload"
  assert.equal(P.getPreferences().workspace.page_size, 48);
});

test('preferences: network error rolls back and reports a code (no false "saved")', async () => {
  const srv = fakeServer(); P.__setRpc((n, a) => srv.rpc(n, a));
  P.clearPreferences(); await P.loadPreferences('u1');
  srv.fail = { message: 'Failed to fetch' };
  await assert.rejects(P.savePreferences('appearance', { contrast: 'high' }), (e) => e.code === 'network');
  assert.equal(P.getPreferences().appearance.contrast, 'standard');
  await assert.rejects(P.savePreferences('appearance', { contrast: 'ultra' }), (e) => e.code === 'invalid');
});

test('preferences: conflict from another device — re-applies only untouched keys', async () => {
  const srv = fakeServer(); P.__setRpc((n, a) => srv.rpc(n, a));
  P.clearPreferences(); await P.loadPreferences('u1');
  // other device changes density
  srv.db.u1.data.appearance = { ...P.DEFAULT_PREFERENCES.appearance, density: 'compact' }; srv.db.u1.updated_at = '2026-11-26T00:00:09Z';
  await P.savePreferences('appearance', { accent: 'bronze' }); // different key → retried after reload
  assert.equal(P.getPreferences().appearance.accent, 'bronze');
  assert.equal(P.getPreferences().appearance.density, 'compact', 'fresher value from the other device kept');
  srv.db.u1.data.appearance = { ...srv.db.u1.data.appearance, accent: 'platinum' }; srv.db.u1.updated_at = '2026-11-26T00:00:59Z';
  await assert.rejects(P.savePreferences('appearance', { accent: 'gold' }), (e) => e.code === 'conflict');
  assert.equal(P.getPreferences().appearance.accent, 'platinum', 'newer data is never overwritten silently');
});

test('preferences: account switch and logout never leak the previous user', async () => {
  const srv = fakeServer(); P.__setRpc((n, a) => srv.rpc(n, a));
  P.clearPreferences(); await P.loadPreferences('u1');
  await P.savePreferences('workspace', { start_page: 'projects' });
  srv.uid = 'u2'; await P.loadPreferences('u2');
  assert.equal(P.getPreferences().workspace.start_page, 'overview');
  assert.equal(P.preferencesState().uid, 'u2');
  P.clearPreferences();
  assert.equal(P.preferencesState().uid, null);
  assert.equal(globalThis.localStorage.getItem('af.prefs.snap'), null);
});

test('preferences: missing migration → defaults + not_installed (site stays usable)', async () => {
  P.__setRpc(async () => ({ data: null, error: { code: 'PGRST202', message: 'Could not find the function public.get_my_preferences' } }));
  P.clearPreferences(); await P.loadPreferences('u9');
  assert.equal(P.preferencesState().error, 'not_installed');
  assert.equal(P.getPreferences().appearance.text_scale, 100);
});

test('preferences: applyAccountPreferences writes scoped data attributes', () => {
  const attrs = {}; const style = {};
  const root = { setAttribute: (k, v) => (attrs[k] = v), style: { setProperty: (k, v) => (style[k] = v), removeProperty: (k) => delete style[k] } };
  const p = P.mergePatch(P.normalizePreferences({}), 'appearance', { text_scale: 120, sidebar: 'compact', accent: 'bronze' });
  P.applyAccountPreferences(p, root);
  assert.equal(attrs['data-af-scale'], '120'); assert.equal(attrs['data-af-sidebar'], 'compact');
  assert.equal(attrs['data-af-ov-stats'], 'on'); assert.equal(attrs['data-af-reveal'], 'on');
  assert.equal(style['--af-text-scale'], '1.2');
});

test('preferences: quiet hours, sorting, notification categories', () => {
  const np = { quiet_enabled: true, quiet_from: '22:00', quiet_to: '08:00' };
  assert.equal(P.inQuietHours(np, new Date(2026, 10, 26, 23, 30)), true);
  assert.equal(P.inQuietHours(np, new Date(2026, 10, 26, 7, 59)), true);
  assert.equal(P.inQuietHours(np, new Date(2026, 10, 26, 12, 0)), false);
  assert.equal(P.inQuietHours({ ...np, quiet_enabled: false }, new Date(2026, 10, 26, 23, 30)), false);
  assert.equal(P.inQuietHours({ quiet_enabled: true, quiet_from: '13:00', quiet_to: '14:00' }, new Date(2026, 10, 26, 13, 30)), true);
  const pr = [{ title: 'b', status: 'done', updated_at: '2026-01-02', created_at: '2026-01-01' }, { title: 'A', status: 'new', updated_at: '2026-01-03', created_at: '2025-12-01' }];
  assert.deepEqual(P.sortProjects(pr, 'name_asc').map((x) => x.title), ['A', 'b']);
  assert.deepEqual(P.sortProjects(pr, 'status').map((x) => x.status), ['new', 'done']);
  assert.deepEqual(P.sortProjects(pr, 'created_desc').map((x) => x.title), ['b', 'A']);
  const fl = [{ name: 'f10', size: 5, created_at: '1' }, { name: 'f2', size: 50, created_at: '2' }];
  assert.deepEqual(P.sortFiles(fl, 'name_asc').map((x) => x.name), ['f2', 'f10']);
  assert.deepEqual(P.sortFiles(fl, 'size_desc').map((x) => x.size), [50, 5]);
  assert.equal(P.notificationCategory('review_request'), 'approvals');
  assert.equal(P.notificationCategory('new_user'), null);
});

test('alerts: pop-up / sound / browser plan respects categories and quiet hours', () => {
  const prefs = P.mergePatch(P.normalizePreferences({}), 'notifications', { sound: true, browser: true, messages: { in_app: false } });
  const noon = new Date(2026, 10, 26, 12, 0);
  assert.deepEqual(A.alertPlan({ type: 'message' }, prefs, { now: noon }), { category: 'messages', quiet: false, toast: false, sound: false, browser: false });
  const pl = A.alertPlan({ type: 'project_status' }, prefs, { now: noon, hidden: true, permission: 'granted' });
  assert.equal(pl.toast && pl.sound && pl.browser, true);
  assert.equal(A.alertPlan({ type: 'project_status' }, prefs, { now: noon, hidden: false, permission: 'granted' }).browser, false, 'no OS popup when the tab is visible');
  const quiet = P.mergePatch(prefs, 'notifications', { quiet_enabled: true, quiet_from: '11:00', quiet_to: '13:00' });
  const q = A.alertPlan({ type: 'project_status' }, quiet, { now: noon, hidden: true, permission: 'granted' });
  assert.equal(q.quiet && !q.toast && !q.sound && !q.browser, true);
});

test('ai usage: normalize, levels, live countdowns, formatting', () => {
  const raw = { enabled: true, daily: { used: 12, limit: 40, remaining: 28, percent: 30, reset_at: '2026-11-27T00:00:00.000Z' }, minute: { used: 6, limit: 6, remaining: 0, retry_after: 18, reset_in: 18, window_seconds: 60 } };
  const n = U.normalizeUsage(raw);
  assert.equal(n.daily.remaining, 28); assert.equal(n.minute.retry_after, 18);
  assert.equal(U.normalizeUsage({ nope: 1 }), null);
  assert.equal(U.normalizeUsage({ daily: { used: 0, limit: 0 } }).daily.percent, 100, 'daily_limit 0 = nothing available, never unlimited');
  assert.equal(U.usageLevel(30, 28), 'ok'); assert.equal(U.usageLevel(70, 12), 'warn'); assert.equal(U.usageLevel(92, 3), 'high'); assert.equal(U.usageLevel(100, 0), 'full');
  const at = Date.parse('2026-11-26T19:41:42Z');
  const live = U.liveUsage(n, at, at + 10_000);
  assert.equal(live.minute.retry_after, 8);
  assert.equal(live.daily.reset_in, Math.round((Date.parse('2026-11-27T00:00:00Z') - at - 10_000) / 1000));
  const later = U.liveUsage(n, at, at + 61_000);
  assert.equal(later.minute.used, 0); assert.equal(later.minute.remaining, 6);
  assert.equal(U.fmtDuration(4 * 3600 + 18 * 60, 'ru'), '4 ч 18 мин');
  assert.equal(U.fmtDuration(18, 'ru'), '18 сек');
  assert.equal(U.fmtDuration(65, 'en'), '1 min 5 s');
});

test('ai usage: a failed refresh never turns into "0 left"', async () => {
  U.__setCaller(async () => ({ enabled: true, daily: { used: 3, limit: 10, remaining: 7, percent: 30, reset_at: '2026-11-27T00:00:00Z' }, minute: null }));
  await U.fetchUsage();
  U.__setCaller(async () => { const e = new Error('network'); e.code = 'network'; throw e; });
  await U.fetchUsage();
  assert.equal(U.usageError(), 'network');
  assert.equal(U.getUsage().daily.remaining, 7);
  U.clearUsage(); assert.equal(U.getUsage(), null);
});

test('settings search: synonyms, RU/EN, layout typos, grouping', () => {
  const top = (q) => S.searchSettings(q).slice(0, 4).map((r) => r.item.id);
  assert.ok(top('цвет').includes('app.accent') && top('цвет').includes('app.theme'));
  assert.equal(top('пароль')[0], 'security.password');
  assert.ok(top('лимит').includes('ai.usage_daily') && top('лимит').includes('ai.usage_minute'));
  assert.ok(top('3д').includes('app.q3d'));
  assert.ok(S.searchSettings('анимация').some((r) => r.item.id === 'app.fx'));
  assert.equal(top('gfhjkm')[0], 'security.password', 'wrong keyboard layout');
  assert.equal(top('password')[0], 'security.password');
  assert.deepEqual(S.searchSettings('zzzqqq'), []);
  const groups = S.groupResults(S.searchSettings('уведомления'));
  assert.equal(groups[0].category, 'notifications');
});

test('settings index: every entry is bilingual, unique and in a known category', () => {
  const cats = new Set(S.SC_CATEGORIES.map((c) => c.id));
  const ids = new Set();
  for (const it of S.SETTINGS_INDEX) {
    assert.ok(!ids.has(it.id), 'duplicate ' + it.id); ids.add(it.id);
    assert.ok(cats.has(it.category), it.id);
    for (const k of ['label_ru', 'label_en', 'description_ru', 'description_en']) assert.ok(String(it[k]).trim(), `${it.id}.${k}`);
    assert.ok(['active', 'device', 'info', 'soon'].includes(it.status));
    assert.ok(!/@|password=|token/i.test(JSON.stringify(it)), 'no personal values indexed');
  }
});

test('i18n: every t() key used by the 3.0 modules exists in RU and EN', () => {
  const files = ['js/components/settings-center.js', 'js/components/account-menu.js', 'js/components/help.js', 'js/components/usage-meter.js', 'js/app/shell.js', 'js/views/ai.js', 'js/core/ai-render.js', 'js/views/projects.js', 'js/views/files.js', 'js/auth/access.js'];
  const ru = new Set(flatKeys(DICT.ru)); const en = new Set(flatKeys(DICT.en));
  const has = (set, key) => set.has(key) || [...set].some((k) => k.startsWith(key + '.')); // arrays/objects
  for (const f of files) {
    const src = readFileSync(join(ROOT, f), 'utf8');
    for (const [, key] of src.matchAll(/\bt\('([\w.]+)'\s*[,)]/g)) { // static keys only (dynamic ones are checked below)
      if (key.endsWith('.')) continue;
      assert.ok(has(ru, key), `RU missing ${key} (${f})`); assert.ok(has(en, key), `EN missing ${key} (${f})`);
    }
  }
  for (const p of ['sc.style.', 'sc.alang.', 'sc.density.', 'sc.contrast.', 'sc.cards.', 'sc.sidebar.', 'sc.accent.', 'sc.view.', 'sc.psort.', 'sc.fsort.', 'sc.perm.']) {
    assert.ok([...ru].some((k) => k.startsWith(p)), p);
  }
  for (const v of P.SPEC.appearance.accent) assert.ok(ru.has('sc.accent.' + v) && en.has('sc.accent.' + v));
  for (const v of P.SPEC.workspace.projects_sort) assert.ok(ru.has('sc.psort.' + v) && en.has('sc.psort.' + v));
  for (const v of P.SPEC.workspace.files_sort) assert.ok(ru.has('sc.fsort.' + v) && en.has('sc.fsort.' + v));
});

test('security: the browser bundle never references server-only quota RPCs or secrets', () => {
  const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : p.endsWith('.js') ? [p] : []; });
  for (const f of walk(join(ROOT, 'js'))) {
    const src = readFileSync(f, 'utf8');
    assert.ok(!/ai_rate_consume|ai_refund|ai_consume|service_role|sb_secret_|GEMINI_API_KEY\s*=/.test(src.replace(/\/\/.*$/gm, '')), 'server-only reference in ' + f);
    assert.ok(!/from\('ai_settings'\)/.test(src) || f.includes(join('js', 'admin')), 'ai_settings read outside admin: ' + f);
  }
});


// =====================================================================
// AF AI 3.1 — rendering, export, history helpers, server prompt contract
// =====================================================================
test('ai render: code blocks are highlighted but always escaped (no XSS, nothing executable)', () => {
  const evil = 'Here:\n```html\n<script>alert(1)</script><img src=x onerror=alert(2)>\n```\nand <b>bold</b> `x<y`';
  const { html: out, blocks } = R.renderAnswer(evil);
  const s = String(out);
  assert.ok(!/<script|<img|<b>/i.test(s), 'raw tags must never pass through');
  assert.ok(s.includes('&lt;script') && s.includes('class="ax-code"'));
  assert.equal(blocks.length, 1); assert.equal(blocks[0].lang, 'html');
  assert.ok(blocks[0].code.includes('<script>alert(1)</script>'), 'raw code kept for copy/download');
  const js = R.highlight('const a = "x"; // note\nreturn 42;', 'javascript');
  assert.ok(js.includes('<span class="tk-k">const</span>') && js.includes('<span class="tk-s">&quot;x&quot;</span>') && js.includes('<span class="tk-c">// note</span>') && js.includes('<span class="tk-n">42</span>'));
  assert.ok(R.highlight('SELECT * FROM t WHERE id = 1', 'sql').includes('<span class="tk-k">SELECT</span>'));
  assert.equal(R.highlight('<b>"q"</b>', 'unknownlang'), '&lt;b&gt;&quot;q&quot;&lt;/b&gt;');
});

test('ai render: unterminated fence, tables, blockquotes', () => {
  const parts = R.splitBlocks('intro\n```py\nprint(1)\n');
  assert.deepEqual(parts.map((p) => p.type), ['text', 'code']); assert.equal(parts[1].open, true);
  const t = String(R.renderAnswer('| A | B |\n|---|:-:|\n| 1 | **2** |\n\n> quote').html);
  assert.ok(t.includes('<table>') && t.includes('<th>A</th>') && t.includes('<strong>2</strong>') && t.includes('<blockquote>'));
});

test('ai export: extension allowlist, safe file names, plain text', () => {
  assert.equal(R.extFor('python'), 'py'); assert.equal(R.extFor('tsx'), 'ts'); assert.equal(R.extFor('HTML'), 'html');
  assert.equal(R.extFor('bash'), 'txt', 'not in allowlist → .txt'); assert.equal(R.extFor('exe'), 'txt'); assert.equal(R.extFor(''), 'txt');
  const f = R.safeFileName('../../Мой <план>: запуск?', 'md');
  assert.match(f, /^af-ai-[\p{L}\p{N}-]+-\d{4}-\d{2}-\d{2}\.md$/u); assert.ok(!f.includes('/') && !f.includes('..') && !f.includes('<'));
  assert.ok(R.safeFileName('x', 'exe').endsWith('.txt'));
  const txt = R.toPlainText('# Title\n**bold** and `code`\n```js\nlet a = 1;\n```');
  assert.ok(txt.startsWith('Title') && txt.includes('bold and code') && txt.includes('let a = 1;') && !txt.includes('```'));
});

test('ai chat utils: date groups, search, effective scope', () => {
  const now = new Date(2026, 10, 26, 22, 0);
  const iso = (d) => d.toISOString();
  const list = [
    { id: 1, title: 'Сегодня', updated_at: iso(new Date(2026, 10, 26, 9)) },
    { id: 2, title: 'Вчера ёлка', updated_at: iso(new Date(2026, 10, 25, 23)) },
    { id: 3, title: 'Неделя', updated_at: iso(new Date(2026, 10, 21)) },
    { id: 4, title: 'Месяц', updated_at: iso(new Date(2026, 10, 2)) },
    { id: 5, title: 'Давно', updated_at: iso(new Date(2025, 0, 1)) },
  ];
  assert.deepEqual(C.groupByDate(list, now).map((g) => g.key), ['today', 'yesterday', 'week', 'month', 'older']);
  assert.deepEqual(C.filterConversations(list, 'ЕЛКА').map((c) => c.id), [2]);
  assert.equal(C.filterConversations(list, '').length, 5);
  assert.equal(C.effectiveScope('chat', 'general'), 'general');
  assert.equal(C.effectiveScope('create', 'af_studio'), 'af_studio');
  assert.equal(C.effectiveScope('brief', 'general'), 'af_studio');
  assert.equal(C.effectiveScope('estimate', 'general'), 'af_studio');
  assert.equal(C.effectiveScope('chat', 'hacker'), 'general');
});

test('ai server contract: output types, scopes and prompts (ai-chat source)', () => {
  const src = readFileSync(join(ROOT, 'supabase/functions/ai-chat/index.ts'), 'utf8');
  const dash = readFileSync(join(ROOT, 'supabase/dashboard/ai-chat.ts'), 'utf8');
  const types = JSON.parse(src.match(/export const OUTPUT_TYPES: OutputType\[\] = (\[[^\]]+\])/)[1].replace(/'/g, '"'));
  assert.deepEqual(types, C.OUTPUT_TYPES, 'client and server output types match');
  for (const ty of types) assert.ok(new RegExp(`\\b${ty}: \\{ en:`).test(src), 'instruction for ' + ty);
  assert.ok(/MODES: Mode\[\] = \['chat', 'create', 'brief', 'estimate', 'builder_hint', 'moodboard'\]/.test(src), 'old modes kept + create');
  assert.ok(src.includes("return json(req, { error: 'bad_output_type' }, 400)") && src.includes("return json(req, { error: 'bad_scope' }, 400)"));
  const general = src.split('general: {')[1].split('af: {')[0];
  assert.ok(!/ONLY the knowledge base|ТОЛЬКО из базы/.test(general), 'general prompt is not limited to the AF knowledge base');
  assert.ok(/NOT limited to AF STUDIO/.test(general) && /Never claim that you ran code/.test(general));
  const webBlock = src.split('web: {')[1].split('create: {')[0];
  assert.ok(/Google Search tool/.test(webBlock) && /no internet access in this request/.test(webBlock), 'web on/off instructions exist');
  assert.ok(src.includes("if (scope === 'af_studio') kb = await loadKnowledge(db, lang);"), 'AF knowledge loaded only for the AF scope');
  assert.ok(/const scope: Scope = AF_MODES\.includes\(mode\) \? 'af_studio' : requested;/.test(src));
  assert.ok(src.indexOf("ai_rate_consume") < src.indexOf("ai_consume', {") && src.includes('await refund(db, uid, day)'), 'every mode is rate-limited before the daily reservation');
  assert.ok(/if \(mode === 'create'\) return Math\.min\(MAX_OUTPUT_TOKENS, style === 'concise' \? 2400 : 3500\)/.test(src));
  assert.ok(dash.includes('buildSystem') && dash.includes("createClient") && !dash.includes("from '../_shared/util.ts'"), 'dashboard single-file version is in sync');
});

test('auth: recovery via token_hash / 6-digit code is wired', () => {
  const auth = readFileSync(join(ROOT, 'js/core/auth.js'), 'utf8');
  const acc = readFileSync(join(ROOT, 'js/auth/access.js'), 'utf8');
  assert.ok(auth.includes("verifyOtp({ token_hash: tokenHash, type: otpType })") && auth.includes("type: 'recovery' })"));
  assert.ok(auth.includes('recoveryFailed'));
  assert.ok(acc.includes('resetCode: viewResetCode') && acc.includes("kind === 'resetCode'"));
  const tpl = readFileSync(join(ROOT, 'supabase/email-templates/reset-password.html'), 'utf8');
  assert.ok(tpl.includes('{{ .TokenHash }}') && tpl.includes('type=recovery') && tpl.includes('{{ .Token }}'));
  const shell = readFileSync(join(ROOT, 'js/app/shell.js'), 'utf8');
  assert.ok(!/path: '\/settings'/.test(shell), 'Settings is no longer a sidebar item');
});


// =====================================================================
// AF AI 3.2 — web search, sources, theme files, favicon
// =====================================================================
test('ai web: search tool is added only for the general scope and can be disabled by admin/user', () => {
  const src = readFileSync(join(ROOT, 'supabase/functions/ai-chat/index.ts'), 'utf8');
  assert.ok(src.includes("const useWeb = scope === 'general' && s.web_search !== false && body.web !== false;"));
  assert.ok(src.includes("...(withWeb ? { tools: [{ google_search: {} }] } : {})"));
  assert.ok(src.includes('res = await call(false);'), 'falls back to an answer without search if the tool is rejected');
  assert.ok(src.includes("[400, 403, 429].includes(res.status)") && src.includes("webNotice = res.status === 429 ? 'search_quota' : 'search_unavailable'"), 'search quota (429) no longer breaks the answer');
  assert.ok(src.includes("replace(/AIza[\\w-]{20,}/g, '***')"), 'API keys are masked in error details');
  assert.ok(src.includes('export function isQuotaExhausted') && src.includes("failure = { code: 'provider_quota', status: 502 };"), 'exhausted Google quota is reported as provider_quota, not overload');
  assert.ok(src.includes('export function extractGrounding') && src.includes("if (sources.length >= 8) break;"));
  assert.ok(/if \(!\/\^https:\\\/\\\/\/i\.test\(url\)/.test(src), 'only https sources are accepted');
  const mig = readFileSync(join(ROOT, 'supabase/migrations/20261126000004_ai_web.sql'), 'utf8');
  assert.ok(mig.includes('add column if not exists web_search boolean not null default true') && mig.includes('add column if not exists sources jsonb'));
});

test('ai web: source links are sanitized on the client', () => {
  assert.equal(C.safeSourceUrl('https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc'), 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc');
  assert.equal(C.safeSourceUrl('javascript:alert(1)'), '');
  assert.equal(C.safeSourceUrl('http://insecure.example'), '');
  assert.equal(C.safeSourceUrl('https://x.y/"><script>'), '');
  assert.equal(C.safeSourceUrl(null), '');
});

test('3.3 design system: one token file, quiet scrollbars, focus, every page links the same layers', () => {
  const tok = readFileSync(join(ROOT, 'css/tokens.css'), 'utf8');
  // 2A palette: light canvas / surfaces / text / borders / accent and the dark graphite theme
  for (const v of ['#FBFBFA', '#F4F4F2', '#FFFFFF', '#18181B', '#64646B', '#E6E6E3', '#9A6A43', '#111113', '#161618', '#ECECEA', '#D2A57A']) assert.ok(tok.includes(v), 'palette ' + v);
  for (const v of ['--fs-12', '--fs-14', '--fs-16', '--fs-24', '--fs-36', '--fs-64', '--r-4', '--r-8']) assert.ok(tok.includes(v + ':'), v);
  const base = readFileSync(join(ROOT, 'css/base.css'), 'utf8');
  assert.ok(base.includes('scrollbar-color') && base.includes('::-webkit-scrollbar-thumb') && base.includes(':focus-visible'));
  const layers = ['css/tokens.css', 'css/base.css', 'css/components.css', 'css/shell.css', 'css/pages.css', 'css/settings.css', 'css/mobile.css'];
  for (const page of ['index.html', 'admin.html']) {
    const h = readFileSync(join(ROOT, page), 'utf8');
    for (const l of layers) assert.ok(h.includes(l), page + ' → ' + l);
    for (const old of ['styles.css', 'platform.css', 'platform-v2.css', 'settings-center.css', 'scrollbars.css']) assert.ok(!h.includes(old), page + ' still links ' + old);
  }
  const ai = readFileSync(join(ROOT, 'css/ai.css'), 'utf8');
  assert.ok(ai.includes('.ax :is(input, textarea):is(:focus, :focus-visible)') && ai.includes('.ax-light--r') && ai.includes('.ax-light--g'));
  assert.ok(ai.includes('--ax-bg: var(--bg)'), 'AF AI uses the shared tokens, not its own palette');
});

test('3.3 design system: no decorative effects, small type scale, few radii, almost no !important', () => {
  const dir = join(ROOT, 'css');
  const all = readdirSync(dir).filter((f) => f.endsWith('.css')).map((f) => readFileSync(join(dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')).join('\n');
  assert.equal((all.match(/(linear|radial|conic)-gradient/g) || []).length, 0, 'gradients');
  assert.ok((all.match(/[;{]\s*backdrop-filter:/g) || []).length <= 1, 'only the public top bar may blur');
  assert.ok(!/text-shadow|drop-shadow/.test(all), 'no glows');
  const noBase = readdirSync(dir).filter((f) => f.endsWith('.css') && f !== 'base.css').map((f) => readFileSync(join(dir, f), 'utf8')).join('\n');
  assert.equal((noBase.match(/!important/g) || []).length, 0, '!important only in base.css (reduced motion, [hidden])');
  const px = new Set([...all.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)].map((m) => m[1]));
  assert.ok([...px].every((v) => ['9', '10'].includes(v)), 'font sizes come from tokens, found raw: ' + [...px]);
  const radii = new Set([...all.matchAll(/border-radius:\s*([^;}]+)/g)].map((m) => m[1].trim()));
  assert.ok(radii.size <= 16, 'radius values: ' + [...radii].join(' | '));
  for (const w of ['orb', 'orbit', 'aura', 'gem', 'beam']) assert.ok(!new RegExp('\\.[\\w-]*\\b' + w + '\\b').test(all), 'decorative class .' + w);
});

test('3.3 copy: no slogans, no decorative English kickers, no invented numbers on the public page', () => {
  const ru = JSON.stringify(DICT.ru);
  for (const bad of ['Создавайте. Исследуйте. Воплощайте', 'Ваше творческое пространство готово']) assert.ok(!ru.includes(bad), bad);
  for (const f of ['views/overview.js', 'views/portfolio.js', 'views/services.js', 'views/projects.js', 'views/lab.js', 'views/messages.js', 'auth/access.js']) {
    const s = readFileSync(join(ROOT, 'js', f), 'utf8');
    assert.ok(!s.includes('af-kicker'), f + ' still has a decorative kicker');
    assert.ok(!/magnetic|tilt\(|countUp|mountAurum/.test(s), f + ' still uses a decorative effect');
  }
  const acc = readFileSync(join(ROOT, 'js/auth/access.js'), 'utf8');
  assert.ok(!/ABOUT\.stats|150\+|98%|24\/7/.test(acc), 'no unverified numbers on the public page');
  assert.equal(t('pub.title1'), 'Увидеть идею');
});

test('3.3 public page: only real works from /images, stock image excluded', () => {
  for (const w of W.WORKS) {
    assert.ok(w.cover.startsWith('images/') && statSync(join(ROOT, w.cover)).isFile(), w.id + ' cover');
    for (const g of w.gallery) assert.ok(statSync(join(ROOT, g)).isFile(), w.id + ' ' + g);
    assert.ok(w.title_ru && w.title_en && w.lead_ru && w.lead_en);
  }
  assert.ok(!W.WORKS.some((w) => w.id === 'aether' || /unsplash/.test(w.cover)), 'stock photo is not a work');
  assert.equal(W.SERVICES.length, 4);
});

test('3.3 workspace helpers: greeting, attention, activity, recency', () => {
  assert.equal(WS.greetingKey(3), 'ws.night'); assert.equal(WS.greetingKey(9), 'ws.morning'); assert.equal(WS.greetingKey(14), 'ws.day'); assert.equal(WS.greetingKey(20), 'ws.evening');
  assert.equal(WS.firstName({ full_name: 'Анна Смирнова' }), 'Анна'); assert.equal(WS.firstName(null, 'sasha@x.ru'), 'sasha');
  const ns = [{ id: 1, type: 'review_request', read_at: null }, { id: 2, type: 'new_user', read_at: null }, { id: 3, type: 'message', read_at: '2026-01-01' }];
  assert.deepEqual(WS.needsAttention(ns).map((n) => n.id), [1]);
  const s = WS.byUpdated([{ id: 'a', updated_at: '2026-01-01' }, { id: 'b', updated_at: '2026-03-01' }, { id: 'c', created_at: '2026-02-01' }]);
  assert.deepEqual(s.map((x) => x.id), ['b', 'c', 'a']);
  // Phase 1A: fixture now carries threads.last_from_admin, which the real schema always has
  const feed = WS.buildActivity({ notifications: [{ created_at: '2026-01-02', payload: { thread_id: 't1' } }], threads: [{ id: 't1', last_message_at: '2026-01-03', last_from_admin: true }, { id: 't2', last_message_at: '2026-01-01', last_from_admin: false }], files: [{ created_at: '2026-01-04' }] });
  assert.deepEqual(feed.map((i) => i.kind), ['file', 'notif', 'thread'], 'thread already covered by a notification is not duplicated');
});

test('1A workspace: own last message is never shown as incoming', () => {
  assert.equal(WS.threadActivityKey({ last_from_admin: false }), 'ws.actThreadMe');
  assert.equal(WS.threadActivityKey({ last_from_admin: true }), 'ws.actThreadStudio');
  // the client replied after the studio: the studio notification stays, the own reply is added as «you sent»
  const feed = WS.buildActivity({
    notifications: [{ created_at: '2026-01-02', type: 'message', payload: { thread_id: 't1' } }],
    threads: [{ id: 't1', last_message_at: '2026-01-03', last_from_admin: false }],
  });
  assert.deepEqual(feed.map((i) => i.kind), ['thread', 'notif']);
  assert.equal(feed[0].key, 'ws.actThreadMe');
  assert.notEqual(t('ws.actThreadMe', { subject: 'x' }), 'ws.actThreadMe');
  assert.notEqual(t('ws.actThreadStudio', { subject: 'x' }), 'ws.actThreadStudio');
});

test('1A workspace: attention excludes status changes, handled and orphaned notifications', () => {
  assert.ok(!WS.ATTENTION_TYPES.includes('project_status'), 'project_status is informational');
  const ns = [
    { id: 'a', type: 'message', read_at: null, payload: { thread_id: 'th-read', project_id: 'p1' } },
    { id: 'b', type: 'message', read_at: null, payload: { thread_id: 'th-unread' } },
    { id: 'c', type: 'review_request', read_at: null, payload: { round_id: 'r-decided', project_id: 'p1' } },
    { id: 'd', type: 'review_request', read_at: null, payload: { round_id: 'r-pending', project_id: 'p1' } },
    { id: 'e', type: 'comment', read_at: null, payload: { project_id: 'p-deleted' } },
    { id: 'f', type: 'project_status', read_at: null, payload: { project_id: 'p1' } },
    { id: 'g', type: 'comment', read_at: '2026-01-01', payload: { project_id: 'p1' } },
    { id: 'h', type: 'new_user', read_at: null, payload: {} },
  ];
  const r = WS.attentionItems(ns, { unreadThreadIds: new Set(['th-unread']), pendingRoundIds: new Set(['r-pending']), projectIds: new Set(['p1']) });
  assert.deepEqual(r.items.map((n) => n.id), ['b', 'd']);
  assert.deepEqual(r.stale.sort(), ['a', 'c', 'e'], 'handled / orphaned ones are reported for marking as read');
  // unknown state never drops items
  assert.deepEqual(WS.attentionItems(ns).items.map((n) => n.id), ['a', 'b', 'c', 'd', 'e']);
  assert.deepEqual(WS.attentionItems(ns).stale, []);
});

test('1A workspace: notification link targets are parsed for existence checks', () => {
  const id = '0b5d1c7e-8a9f-4c2b-9d3e-1f2a3b4c5d6e';
  assert.deepEqual(WS.linkTarget('#/projects/' + id + '?tab=review'), { kind: 'project', id });
  assert.deepEqual(WS.linkTarget('#/messages/' + id), { kind: 'thread', id });
  assert.equal(WS.linkTarget('admin.html#/projects/' + id), null);
  assert.equal(WS.linkTarget('#/projects/not-a-uuid'), null);
  assert.equal(WS.linkTarget(undefined), null);
});

test('1A workspace: admin and client views are separated; counters are exact', () => {
  const ov = readFileSync(join(ROOT, 'js/views/overview.js'), 'utf8');
  assert.ok(ov.includes('auth.isAdmin ? renderAdmin(el) : renderClient(el)'));
  const admin = ov.slice(ov.indexOf('async function renderAdmin'));
  assert.ok(admin.includes("rpc('admin_stats')") && admin.includes("rpc('admin_activity'"), 'admin summary uses the existing RPCs');
  assert.ok(!admin.includes('listProjects(') && !admin.includes('ws.att.'), 'no client lists or client wording in the admin view');
  const client = ov.slice(ov.indexOf('async function renderClient'), ov.indexOf('function attentionSub'));
  assert.ok(!/admin_stats|admin\.html/.test(client), 'no admin data in the client view');
  const shell = readFileSync(join(ROOT, 'js/app/shell.js'), 'utf8');
  assert.ok(shell.includes('countUnreadNotifications()') && !shell.includes("notifs.filter((n) => !n.read_at).length;\n  const dot"), 'badge uses the exact server count');
  const chat = readFileSync(join(ROOT, 'js/components/chat.js'), 'utf8');
  assert.ok(chat.includes('markThreadNotificationsRead(threadId)'), 'opening a thread clears its notifications');
  const api = readFileSync(join(ROOT, 'js/core/api.js'), 'utf8');
  const fn = api.slice(api.indexOf('export async function markThreadNotificationsRead'));
  assert.ok(fn.includes(".eq('user_id', auth.user.id)") && fn.includes("markNotificationsRead(") && !fn.includes(".update("), 'only own rows, only via the existing RPC');
});

test('1A AF AI: request id is reused only for a retry of the same question in the same chat', () => {
  let n = 0; const mk = () => 'id-' + (++n);
  assert.equal(C.requestIdFor(null, 'q', 'c1', mk), 'id-1');
  const failed = { q: 'q', conv: 'c1', id: 'id-1' };
  assert.equal(C.requestIdFor(failed, 'q', 'c1', mk), 'id-1', 'same question, same chat → same id');
  assert.equal(C.requestIdFor(failed, 'other', 'c1', mk), 'id-2');
  assert.equal(C.requestIdFor(failed, 'q', 'c2', mk), 'id-3');
  assert.equal(C.requestIdFor({ q: 'q', conv: null, id: 'x' }, 'q', undefined, mk), 'x', 'new chat: null and undefined are the same');
  assert.deepEqual(C.UNCERTAIN_ERRORS, ['network', 'provider_timeout']);
});

test('1A AF AI: save status never claims a save that did not happen', () => {
  assert.equal(C.saveStatus({ saved: true, conversation_id: 'c' }), 'saved');
  assert.equal(C.saveStatus({ saved: false, save_error: 'messages_insert_failed', conversation_id: null }), 'not_saved');
  assert.equal(C.saveStatus({ saved: true, save_error: 'previous_answer_kept', conversation_id: 'c' }), 'kept_old');
  assert.equal(C.saveStatus({ saved: null, ephemeral: true }), 'ephemeral');
  assert.equal(C.saveStatus({ ephemeral: false, conversation_id: 'c' }), 'saved', 'server before 1A (no saved field)');
  assert.equal(C.saveStatus({ ephemeral: false, conversation_id: null }), 'ephemeral');
  assert.equal(C.saveStatus(null), 'ephemeral');
  for (const k of ['ax.notSaved', 'ax.notSavedNote', 'ax.keptOld', 'ax.duplicate', 'ax.networkRetry', 'ax.handoffAlready', 'ax.handoffLimited']) assert.notEqual(t(k, { time: '1' }), k);
});

test('1A server: handoff goes through user JWT + limits, saves are reported, retries are not charged twice', () => {
  const src = readFileSync(join(ROOT, 'supabase/functions/ai-chat/index.ts'), 'utf8');
  const h = src.slice(src.indexOf("if (body.action === 'handoff')"), src.indexOf('// ---------------------------------------------------------------- validate'));
  assert.ok(h.includes('handoffVerdict(') && h.includes('userClient(auth.token)'), 'limits + user JWT');
  assert.ok(h.includes("asUser.from('threads').insert") && h.includes("asUser.from('messages').insert"), 'thread and message are not written with the service key');
  assert.ok(h.includes('duplicate: true') && h.includes("error: 'handoff_limited'"), 'repeat → same thread; limit → clear error');
  const persist = src.slice(src.indexOf('// ---------------------------------------------------------------- persist'));
  assert.ok(persist.includes('saved = true') && persist.includes("saveError = 'messages_insert_failed'") && persist.includes('save_error: saveError'));
  const ins = persist.indexOf("from('ai_messages').insert(rows)"); const del = persist.indexOf("from('ai_messages').delete().in('id', replaceIds)");
  assert.ok(ins > 0 && del > ins, 'regenerate: the old pair is deleted only after the new one is stored');
  const dup = src.indexOf("error: 'duplicate_request'"); const charge = src.indexOf("db.rpc('ai_rate_consume'");
  assert.ok(dup > 0 && dup < charge, 'duplicate check happens before anything is charged');
  assert.ok(src.includes("update({ request_id: null })") && !src.includes("ai_request_events').delete()"), 'failed requests stay counted in the minute limit');
  const notify = readFileSync(join(ROOT, 'supabase/functions/notify/index.ts'), 'utf8');
  assert.ok(notify.includes('telegramMode(') && notify.includes("tgMode === 'send'"), 'Telegram flood guard');
});

test('1A Edge Functions: one source of truth, dashboard files are generated', () => {
  for (const n of ['ai-chat', 'notify', 'delete-account']) {
    const d = readFileSync(join(ROOT, 'supabase/dashboard', n + '.ts'), 'utf8');
    assert.ok(d.startsWith('// AF STUDIO — Edge Function «' + n + '» — GENERATED') && d.includes('DO NOT EDIT THIS FILE'), n);
    assert.ok(!d.includes("from '../_shared/"), n + ': shared modules are inlined');
    const body = readFileSync(join(ROOT, 'supabase/functions', n, 'index.ts'), 'utf8').replace(/^import[^\n]*\n/gm, '').trim();
    assert.ok(d.includes(body.slice(0, 400)) && d.includes(body.slice(-400)), n + ': dashboard copy contains the current source');
  }
});

test('1A dependencies: exact versions, SRI on external scripts, dark theme is the default', () => {
  const sb = readFileSync(join(ROOT, 'js/lib/supabase.js'), 'utf8');
  assert.ok(/supabase-js@2\.\d+\.\d+\/\+esm/.test(sb) && !sb.includes('supabase-js@2/+esm'));
  const lab = readFileSync(join(ROOT, 'js/views/lab.js'), 'utf8');
  assert.ok(/const V = '\d+\.\d+\.\d+'/.test(lab) && /KH_REV = '[0-9a-f]{40}'/.test(lab) && !lab.includes('@main/') && !lab.includes('/main/Models'));
  for (const page of ['index.html', 'admin.html']) {
    const h = readFileSync(join(ROOT, page), 'utf8');
    for (const m of h.matchAll(/<script\b[^>]*src="https:[^"]+"[^>]*>/g)) assert.ok(/integrity="sha384-/.test(m[0]), page + ': ' + m[0].slice(0, 80));
    assert.ok(h.includes('<body class="dark af-booting">'), page + ' boots dark');
  }
  assert.ok(readFileSync(join(ROOT, 'js/views/moodboard.js'), 'utf8').includes("integrity: 'sha384-"));
  assert.ok(readFileSync(join(ROOT, 'js/core/theme.js'), 'utf8').includes("|| 'dark'"));
  assert.ok(!readFileSync(join(ROOT, 'js/auth/access.js'), 'utf8').includes('theme-light'), 'public page follows the theme');
});

test('3.3 search palette and Recent: ranking, ё/е, merge order', () => {
  const items = [{ title: 'Aurora Residence', sub: 'Проект' }, { title: 'Ёлка', sub: 'файл' }, { title: 'Neon Drift', sub: 'aurora variant' }];
  assert.deepEqual(SU.rankItems(items, 'aurora').map((x) => x.title), ['Aurora Residence', 'Neon Drift']);
  assert.deepEqual(SU.rankItems(items, 'елка').map((x) => x.title), ['Ёлка']);
  assert.equal(SU.rankItems(items, 'zzz').length, 0);
  assert.equal(SU.rankItems(items, '', 2).length, 2);
  const rows = SU.mergeRecent({ projects: [{ id: 'p', title: 'P', number: 7, status: 'review', updated_at: '2026-01-02' }], files: [{ id: 'f', name: 'r.jpg', created_at: '2026-01-03', project_id: 'p' }], chats: [{ id: 'c', title: 'Chat', updated_at: '2026-01-01' }] });
  assert.deepEqual(rows.map((r) => r.kind), ['file', 'project', 'chat']);
  assert.equal(rows[0].href, '#/projects/p?tab=files');
});

test('3.3 navigation: Notion-like groups, every item is routed and translated', () => {
  const shell = readFileSync(join(ROOT, 'js/app/shell.js'), 'utf8'); const main = readFileSync(join(ROOT, 'js/main.js'), 'utf8');
  const paths = [...shell.slice(shell.indexOf('export const NAV'), shell.indexOf('const MOBILE_TABS')).matchAll(/path: '([^']+)', key: '([^']+)'/g)];
  assert.ok(paths.length >= 14);
  for (const [, p, k] of paths) {
    assert.ok(main.includes(`['${p}',`), 'route ' + p);
    assert.notEqual(t('nav.' + k), 'nav.' + k); setLang('en'); assert.notEqual(t('nav.' + k), 'nav.' + k); setLang('ru');
  }
  for (const g of ['gWorkspace', 'gStudio', 'gWork', 'gTools']) assert.notEqual(t('nav.' + g), 'nav.' + g);
  assert.ok(shell.includes("e.key === 'k'") && shell.includes('openPalette'), 'Ctrl+K search');
  const lab = readFileSync(join(ROOT, 'js/views/lab.js'), 'utf8');
  assert.ok(lab.includes("t('lab.ownGroup')") && lab.includes("t('lab.demoGroup')"), '3D Lab separates studio models from demo models');
});

test('favicon: files exist and are linked with paths relative to the repository folder', () => {
  const svg = readFileSync(join(ROOT, 'favicon.svg'), 'utf8');
  assert.ok(svg.startsWith('<svg') && svg.includes('viewBox="0 0 64 64"') && !/<script|<text/i.test(svg));
  const png = (f) => readFileSync(join(ROOT, f));
  const size = (b) => [b.readUInt32BE(16), b.readUInt32BE(20)];
  assert.deepEqual(size(png('favicon-16x16.png')), [16, 16]);
  assert.deepEqual(size(png('favicon-32x32.png')), [32, 32]);
  assert.deepEqual(size(png('apple-touch-icon.png')), [180, 180]);
  for (const page of ['index.html', 'admin.html', 'project.html']) {
    const h = readFileSync(join(ROOT, page), 'utf8');
    assert.ok(h.includes('<link rel="icon" href="favicon.svg" type="image/svg+xml" />'), page);
    assert.ok(h.includes('href="apple-touch-icon.png"') && !/href="\/favicon/.test(h), page + ': relative paths (work under /AF-STUDIO/)');
  }
});


// =====================================================================
// Mobile redesign — static guarantees (layout itself is checked by tests/mobile/mobile.spec.mjs)
// =====================================================================
/** top-level CSS rules that are NOT inside an @media / @supports block */
function topLevelRules(css) {
  css = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = []; let depth = 0; let buf = '';
  for (const ch of css) {
    if (ch === '{') { if (depth === 0) { const head = buf.trim(); if (!/^@(media|supports)/.test(head)) out.push(head); } depth++; buf = ''; }
    else if (ch === '}') { depth--; buf = ''; }
    else if (depth === 0) buf += ch;
  }
  return out;
}

test('mobile: css/mobile.css never touches desktop (all rules are inside mobile/touch media queries)', () => {
  const css = readFileSync(join(ROOT, 'css/mobile.css'), 'utf8');
  assert.deepEqual(topLevelRules(css), [], 'no top-level rules');
  const heads = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/@media([^{]+)\{/g)].map((m) => m[1].trim());
  for (const h of heads) assert.ok(/max-width:\s*(860|600|380)px|hover:\s*none/.test(h), 'media query must be mobile/touch only: ' + h);
  assert.ok(!/body\s*\{[^}]*overflow-x:\s*hidden/.test(css), 'overflow-x: hidden on body would break position: sticky');
  for (const page of ['index.html', 'admin.html']) assert.ok(readFileSync(join(ROOT, page), 'utf8').includes('css/mobile.css'), page);
});

test('mobile: keyboard detection', () => {
  assert.equal(MOB.keyboardOpen(844, 500, true), true);
  assert.equal(MOB.keyboardOpen(844, 800, true), false, 'small toolbar change is not a keyboard');
  assert.equal(MOB.keyboardOpen(844, 400, false), false, 'no text field focused');
  assert.equal(MOB.keyboardOpen(0, 0, true), false);
});

test('mobile: runtime helpers, 3D Lab limits, file preview are wired', () => {
  const main = readFileSync(join(ROOT, 'js/main.js'), 'utf8'); const adm = readFileSync(join(ROOT, 'js/admin/main.js'), 'utf8');
  assert.ok(main.includes('initMobile();') && adm.includes('initMobile();'));
  const lab = readFileSync(join(ROOT, 'js/views/lab.js'), 'utf8');
  assert.ok(lab.includes("mobile ? (q === 'low' ? 1 : 1.5) : q === 'high' ? 2 : q === 'medium' ? 1.5 : 1"), 'desktop pixel ratio unchanged, phones capped at 1.5');
  assert.ok(lab.includes("const sm = q === 'high' && !mobile ? 2048 : mobile ? 512 : 1024;") && lab.includes('pseudoFs(true)') && lab.includes("removeEventListener('keydown', onFsKey)"));
  const pd = readFileSync(join(ROOT, 'js/views/project-detail.js'), 'utf8');
  assert.ok(pd.includes("$$('.pr-file__ico img', root)") && pd.includes("f.mime?.startsWith('image/')"));
  assert.equal(typeof t('lab.hintTouch'), 'string'); assert.notEqual(t('lab.hintTouch'), 'lab.hintTouch');
  assert.notEqual(t('files.preview', { name: 'x' }), 'files.preview');
});


// =====================================================================
// 2A workspace interface — local stores, AF AI hand-over, navigation, styles
// =====================================================================
test('2A local stores: pins, visits → continue list, quick tasks (per user, defensive)', async () => {
  const L = await import('../js/core/local-store.js');
  globalThis.window = { ...globalThis.window, dispatchEvent: () => true };
  globalThis.CustomEvent = globalThis.CustomEvent || class { constructor(n) { this.type = n; } };
  assert.equal(L.togglePin('u1', 'p1'), true); assert.equal(L.togglePin('u1', 'p2'), true);
  assert.deepEqual(L.getPins('u1'), ['p2', 'p1']); assert.deepEqual(L.getPins('u2'), [], 'other user sees nothing');
  assert.equal(L.togglePin('u1', 'p1'), false); assert.deepEqual(L.getPins('u1'), ['p2']);
  assert.equal(L.togglePin('u1', '../../x'), false, 'garbage ids are ignored');
  L.recordVisit('u1', 'b', 1000); L.recordVisit('u1', 'a', 2000); L.recordVisit('u1', 'gone', 3000);
  const pr = [{ id: 'a', updated_at: '2026-01-01' }, { id: 'b', updated_at: '2026-01-02' }, { id: 'c', updated_at: '2026-03-01' }];
  assert.deepEqual(L.continueList(pr, L.getVisits('u1'), 3).map((x) => [x.p.id, x.kind]), [['a', 'opened'], ['b', 'opened'], ['c', 'updated']], 'deleted project dropped, opened first');
  const tk = L.addTask('u1', '  Позвонить в студию  '); assert.equal(tk.text, 'Позвонить в студию');
  assert.equal(L.addTask('u1', '   '), null);
  L.toggleTask('u1', tk.id); assert.equal(L.getTasks('u1')[0].done, true);
  L.clearDoneTasks('u1'); assert.equal(L.getTasks('u1').length, 0);
  globalThis.localStorage.setItem('af.tasks.u3', '{"not":"a list"}'); assert.deepEqual(L.getTasks('u3'), []);
});

test('2A AF AI launch: one-shot, only known modes and output types', async () => {
  const mem = {}; globalThis.sessionStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
  const { setAiLaunch, takeAiLaunch } = await import('../js/core/launch.js');
  setAiLaunch({ mode: 'create', type: 'document', text: 'Бриф' });
  assert.deepEqual(takeAiLaunch(), { mode: 'create', type: 'document', text: 'Бриф', send: false });
  assert.equal(takeAiLaunch(), null, 'consumed once');
  setAiLaunch({ mode: 'evil', type: 'exe', text: 'x', send: true });
  assert.deepEqual(takeAiLaunch(), { mode: 'chat', type: null, text: 'x', send: true });
  setAiLaunch({ send: true, text: '  ' }); assert.equal(takeAiLaunch().send, false, 'empty text is never sent');
  const ai = readFileSync(join(ROOT, 'js/views/ai.js'), 'utf8');
  assert.ok(ai.includes('const launch = conversationId ? null : takeAiLaunch();'), 'AF AI picks the launch up only for a new chat');
});

test('2A shell: sidebar areas, real create actions, studio route, workspace styles', () => {
  const shell = readFileSync(join(ROOT, 'js/app/shell.js'), 'utf8'); const main = readFileSync(join(ROOT, 'js/main.js'), 'utf8');
  for (const p of ['/overview', '/projects', '/ai', '/documents', '/files', '/tasks', '/studio', '/lab']) assert.ok(shell.includes(`path: '${p}'`) && main.includes(`['${p}',`), p);
  for (const k of ['project', 'chat', 'document', 'site', 'slides', 'moodboard', 'upload']) assert.ok(shell.includes(`it('${k}'`), 'create item ' + k);
  assert.ok(shell.includes("data-pop=\"ws\"") && shell.includes("data-sec=\"${id}\"") && shell.includes('data-side-toggle'), 'workspace switcher, sections, collapse');
  assert.ok(!readFileSync(join(ROOT, 'js/core/router.js'), 'utf8').includes("'/studio': '/overview'"), '/studio is a page, not an alias');
  const h = readFileSync(join(ROOT, 'index.html'), 'utf8');
  assert.ok(h.indexOf('css/workspace.css') > h.indexOf('css/mobile.css'), 'workspace layer is linked last');
  const ws = readFileSync(join(ROOT, 'css/workspace.css'), 'utf8');
  assert.ok(ws.includes('body.ax-full :is(.wx-side, .wx-top, .wx-tabbar, .wx-scrim)'), 'AF AI full screen hides the new frame');
  assert.ok(ws.includes('@media (max-width: 860px)') && ws.includes('@media (min-width: 861px) and (max-width: 1100px)'), 'phone and tablet layouts');
  for (const k of ['ov.title', 'ov.sub']) assert.notEqual(t('wx.' + k), 'wx.' + k);
  assert.equal(t('wx.ov.title'), 'Добро пожаловать в AF STUDIO');
});


// =====================================================================
// 2B public website — routes, copy, theme separation, personal data
// =====================================================================
test('2B site paths: public vs workspace routes', async () => {
  const P = await import('../js/site/paths.js');
  for (const p of ['/', '/pricing', '/pricing/free', '/product/3d-lab', '/solutions/teams', '/resources/api', '/company/terms', '/login', '/signup']) assert.ok(P.isSitePath(p), p);
  for (const p of ['/overview', '/projects', '/projects/abc', '/ai', '/documents', '/tasks', '/studio', '/lab', '/settings', '']) assert.ok(!P.isSitePath(p), p);
  assert.equal(P.hashPath('#/pricing/free?x=1'), '/pricing/free'); assert.equal(P.hashPath(''), ''); assert.equal(P.hashPath('#'), '');
  assert.ok(!P.isSiteHash(''), 'an empty hash is decided by the session (site for guests, workspace for members)');
});

test('2B site copy: RU and EN have identical structure (keys and list lengths)', async () => {
  const { RU } = await import('../js/site/content-ru.js'); const { EN } = await import('../js/site/content-en.js');
  const shape = (o, p = '') => (Array.isArray(o) ? [p + '#' + o.length, ...o.flatMap((v, i) => (v && typeof v === 'object' ? shape(v, p + i + '.') : []))]
    : Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? shape(v, p + k + '.') : [p + k])));
  assert.deepEqual(shape(RU).sort(), shape(EN).sort());
});

test('2B site: every menu item is a real page in both languages, no dead or "#" links', async () => {
  const S = await import('../js/site/site.js');
  const P = await import('../js/site/paths.js');
  for (const m of S.MENUS) for (const [, path] of m.items) assert.ok(S.SITE_ROUTES.includes(path), path);
  for (const lang of ['ru', 'en']) {
    setLang(lang);
    for (const path of S.SITE_ROUTES) {
      const r = S.resolvePage(path);
      assert.notEqual(r.id, 'not-found', lang + ' ' + path);
      assert.ok(!/undefined|\[object Object\]|NaN/.test(r.html), lang + ' ' + path + ' renders a placeholder');
      assert.ok(!/href="#"/.test(r.html), lang + ' ' + path + ' has href="#"');
      for (const [, h] of r.html.matchAll(/href="#([^"]*)"/g)) {
        const p = h.split('?')[0];
        if (P.isSitePath(p)) assert.notEqual(S.resolvePage(p).id, 'not-found', `${lang} ${path} → dead link ${h}`);
      }
    }
    assert.equal(S.resolvePage('/pricing/gold').id, 'not-found');
  }
  setLang('ru');
  const pricing = S.resolvePage('/pricing').html;
  assert.ok(!/₽\s*\d|\$\s*\d|\d+\s*₽/.test(pricing), 'no invented prices');
});

test('2B theme separation: website and workspace keep their own theme', () => {
  const th = readFileSync(join(ROOT, 'js/core/theme.js'), 'utf8');
  assert.ok(th.includes("const SITE_KEY = 'af.site.theme'") && th.includes("=== 'dark' ? 'dark' : 'light'"), 'website: light by default, own key');
  const site = th.slice(th.indexOf('export function applySiteTheme'), th.indexOf('export function initTheme'));
  assert.ok(!site.includes('localStorage.setItem(KEY') && !site.includes("'af:theme'"), 'website switch never writes the workspace theme');
  const main = readFileSync(join(ROOT, 'js/main.js'), 'utf8');
  assert.ok(main.includes("mounted = 'app';") && main.includes('initTheme(); // 2B'), 'workspace re-applies its own theme');
  const router = readFileSync(join(ROOT, 'js/core/router.js'), 'utf8');
  assert.ok(router.includes('isSitePath(parseHash().path)'), 'workspace router ignores website routes');
});

test('2B personal data: none in the public interface, metadata, config or the AI prompt', () => {
  // the guarded words are stored encoded so that this public file does not repeat them
  const WORDS = ["0KTRgNC+0LvQvtCy", "RnJvbG92", "0JDQu9C10LrRgdCw0L3QtNGAINCU0LzQuNGC0YDQuNC10LLQuNGH", "QWxleGFuZGVyIERtaXRyaWV2aWNo", "0JDQu9C10LrRgdCw0L3QtNGAINCk0YDQvtC70L7Qsg==", "QWxleGFuZGVyIEZyb2xvdg==", "0KPQt9C70L7Qsg==", "VXpsb3Y=", "0KLRg9C70YzRgdC60LDRjw==", "VHVsYSBPYmxhc3Q=", "ZW5lbXkxMDMy", "dC5tZS91Z3Vybw==", "OTAyLTY3LTY5"].map((b) => Buffer.from(b, 'base64').toString('utf8'));
  const RE = new RegExp(WORDS.map((w) => w.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')).join('|'));
  const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
  const files = [...walk(join(ROOT, 'js')), ...walk(join(ROOT, 'css')), join(ROOT, 'index.html'), join(ROOT, 'admin.html'), join(ROOT, '404.html'),
    join(ROOT, 'supabase/functions/ai-chat/index.ts'), join(ROOT, 'supabase/dashboard/ai-chat.ts')];
  for (const f of files) assert.ok(!RE.test(readFileSync(f, 'utf8')), 'personal data in ' + f);
  const cfg = readFileSync(join(ROOT, 'js/config.js'), 'utf8');
  assert.ok(/email: ''/.test(cfg) && /telegram: ''/.test(cfg) && /phone: ''/.test(cfg), 'no personal contacts in the config');
});


// =====================================================================
// 2C cinematic introduction — first visit lands on the start page, demos are complete
// =====================================================================
test('2C first visit: the start page is the default, the sign-in page needs a reason', async () => {
  const { authLanding } = await import('../js/site/paths.js');
  assert.equal(authLanding({ path: '' }), 'keep', 'site root shows the start page');
  assert.equal(authLanding({ path: '/signup', firstVisit: true }), 'home', 'first ever visit straight to sign-up → start page');
  assert.equal(authLanding({ path: '/login', firstVisit: true }), 'home');
  assert.equal(authLanding({ path: '/signup' }), 'keep', 'later visits: an explicit sign-up link works');
  assert.equal(authLanding({ path: '/pricing' }), 'keep');
  assert.equal(authLanding({ path: '/projects/x', deepLink: true }), 'auth', 'a protected workspace link asks to sign in');
  assert.equal(authLanding({ path: '/overview', deepLink: true, signedOut: true }), 'home', 'after signing out → start page');
  assert.equal(authLanding({ path: '', forced: true }), 'auth', 'email links / recovery / account switch');
  assert.equal(authLanding({ path: '/signup', signedIn: true, firstVisit: true }), 'keep');
  const main = readFileSync(join(ROOT, 'js/main.js'), 'utf8');
  assert.ok(main.includes("else sessionStorage.removeItem('af.returnTo');"), 'a stale return mark from an earlier visit is dropped');
  const acc = readFileSync(join(ROOT, 'js/auth/access.js'), 'utf8');
  assert.ok(!acc.includes("sessionStorage.getItem('af.returnTo'))"), 'the return mark alone never forces the sign-in page');
});

test('2C cinema: hero windows, five film chapters, seven feature demos, reduced motion', async () => {
  globalThis.window = { ...globalThis.window, matchMedia: () => ({ matches: false }) };
  const Cn = await import('../js/site/cinema.js');
  const { RU } = await import('../js/site/content-ru.js');
  setLang('ru');
  const hero = String(Cn.heroStage());
  for (const w of ['cn-w-main', 'cn-w-ai', 'cn-w-doc', 'cn-w-site', 'cn-w-create', 'cn-w-proj']) assert.ok(hero.includes(w), w);
  const film = String(Cn.filmBlock());
  assert.equal((film.match(/data-chapter="/g) || []).length, RU.cine.film.chapters.length);
  assert.deepEqual(Cn.DEMO_KINDS.sort(), ['ai', 'collab', 'create', 'dev', 'lab', 'projects', 'space']);
  for (const k of Cn.DEMO_KINDS) assert.ok(RU.cine.feats[k], 'copy for ' + k);
  const S = await import('../js/site/site.js');
  const home = S.resolvePage('/').html;
  assert.ok(home.includes('data-cn="hero"') && home.includes('data-cn="film"') && home.includes('data-scroll-to="st-film"'));
  for (const k of Cn.DEMO_KINDS) assert.ok(home.includes(`data-cn="${k}"`), 'demo on the home page: ' + k);
  assert.ok(home.indexOf('href="#/signup"') > -1 && home.indexOf('acc-card') === -1, 'the home page links to sign-up but never shows the form');
  const css = readFileSync(join(ROOT, 'css/cinema.css'), 'utf8');
  assert.ok(css.includes('@media (prefers-reduced-motion: reduce)') && css.includes('.is-run .cn-cube { animation-play-state: running; }'), 'motion is reduced and runs only when visible');
  const cin = readFileSync(join(ROOT, 'js/site/cinema.js'), 'utf8');
  assert.ok(cin.includes('IntersectionObserver') && cin.includes("document.addEventListener('visibilitychange'"), 'demos pause off-screen and in hidden tabs');
  assert.ok(!/<video|\.mp4|\.webm/.test(cin), 'no fake video');
});


// =====================================================================
// Phase 3 — universal workspace
// =====================================================================
const M3 = await import('../js/core/ws-model.js');

test('Phase 3 model: uploads are checked like on the server (type, size, safe names)', () => {
  assert.equal(M3.checkUpload({ name: 'run.exe', size: 10 }).error, 'w3.err.file_type');
  assert.equal(M3.checkUpload({ name: 'page.html', size: 10 }).error, 'w3.err.file_type', 'no HTML in user files');
  assert.equal(M3.checkUpload({ name: 'a.pdf', size: 0 }).error, 'w3.err.file_empty');
  assert.equal(M3.checkUpload({ name: 'a.pdf', size: 51 * 1048576 }).error, 'w3.err.file_too_big');
  assert.equal(M3.checkUpload({ name: 'Plan.XLSX', size: 5 }).ext, 'xlsx');
  assert.equal(M3.checkUpload({ name: 'scene.blend', size: 5 }).mime, 'application/octet-stream');
  const n = M3.safeName('../../Отчёт <script>.pdf');
  assert.ok(n.endsWith('.pdf') && !/[/<>\\]/.test(n), n);
  const sql = readFileSync(join(ROOT, 'supabase/migrations/20261128000001_workspace.sql'), 'utf8');
  for (const ext of M3.ALLOWED_EXT) assert.ok(sql.includes(`'${ext}'`), 'server allowlist has ' + ext);
});

test('Phase 3 model: folders, deadlines, board order, calendar, highlight', () => {
  const F = [{ id: 'a', name: 'A', project_id: null, parent_id: null }, { id: 'b', name: 'B', project_id: null, parent_id: 'a' }, { id: 'c', name: 'C', project_id: null, parent_id: 'b' }];
  assert.deepEqual(M3.folderPath(F, 'c').map((f) => f.id), ['a', 'b', 'c']);
  assert.deepEqual([...M3.subtreeIds(F, 'a')].sort(), ['a', 'b', 'c']);
  assert.equal(M3.folderPath([{ id: 'x', parent_id: 'y' }, { id: 'y', parent_id: 'x' }], 'x').length, 2, 'cycles never loop');
  const today = new Date(2026, 10, 28);
  assert.equal(M3.dueState({ due_date: '2026-11-27', status: 'todo' }, today), 'overdue');
  assert.equal(M3.dueState({ due_date: '2026-11-27', status: 'done' }, today), null);
  const T = [{ id: 1, due_date: '2026-12-01', status: 'todo', priority: 'low' }, { id: 2, due_date: '2026-11-20', status: 'todo', priority: 'high' }, { id: 3, due_date: '2027-03-01', status: 'todo' }, { id: 4, due_date: '2026-11-29', status: 'done' }];
  assert.deepEqual(M3.upcoming(T, 14, today).map((x) => x.id), [2, 1]);
  assert.equal(M3.between(1, 3), 2); assert.equal(M3.between(null, null), 1000);
  const g = M3.monthGrid(2026, 10); assert.equal(g.length, 42); assert.equal(g[0].iso, '2026-10-26');
  assert.equal(M3.highlight('Ёлка <b>', 'елка'), '<mark>Ёлка</mark> &lt;b&gt;', 'escaped, ё-insensitive');
  assert.deepEqual(M3.progress([{ status: 'done' }, { status: 'todo' }]), { all: 2, done: 1, pct: 50 });
});

test('Phase 3 database: own tables only, RLS everywhere, private bucket, rollback exists', () => {
  const sql = readFileSync(join(ROOT, 'supabase/migrations/20261128000001_workspace.sql'), 'utf8');
  const tables = [...sql.matchAll(/create table if not exists public\.(ws_\w+)/g)].map((m) => m[1]);
  assert.equal(tables.length, 11);
  for (const tb of tables) assert.ok(sql.includes(`'${tb}'`), 'RLS loop covers ' + tb);
  assert.ok(/alter table public\.%I enable row level security/.test(sql));
  assert.ok(!/drop table|alter table public\.(projects|files|favorites|profiles)\b/i.test(sql), 'old tables are never changed');
  assert.ok(sql.includes("('workspace-files', 'workspace-files', false") && sql.includes('public = false'), 'bucket is private');
  assert.ok(!/wsf_\w+" on storage\.objects for update/.test(sql), 'no overwrite of uploaded objects');
  assert.ok(sql.includes('security invoker') && sql.includes('function public.ws_search'), 'search respects RLS');
  assert.ok(sql.includes("metadata->>'size'") && sql.includes("metadata->>'mimetype'"), 'size and type come from Storage');
  assert.ok(sql.includes('revoke all on public.ws_workspaces') && sql.includes('from anon'), 'anon gets nothing');
  const fix = readFileSync(join(ROOT, 'supabase/migrations/20261128000002_workspace_fix.sql'), 'utf8');
  for (const s of [sql, fix]) assert.ok(!/if[^\n]*tg_table_name[^\n]*new\.(folder_id|parent_id|document_id)/.test(s), 'table-specific NEW fields only inside their own branch');
  assert.ok(fix.includes('af_selftest_ok'), 'the fix runs a rolled-back self-test');
  const down = readFileSync(join(ROOT, 'supabase/rollback/20261128000001_workspace_down.sql'), 'utf8');
  for (const tb of tables) assert.ok(down.includes('public.' + tb), 'rollback drops ' + tb);
  const del = readFileSync(join(ROOT, 'supabase/functions/delete-account/index.ts'), 'utf8');
  assert.ok(del.includes("'workspace-files'"), 'account deletion removes workspace files');
});

test('Phase 3 routes: every workspace page is routed; old order links keep working', () => {
  const main = readFileSync(join(ROOT, 'js/main.js'), 'utf8');
  for (const p of ['/projects', '/projects/:id', '/documents', '/documents/:id', '/files', '/tasks', '/favorites', '/recent', '/trash', '/orders', '/orders/files']) assert.ok(main.includes(`['${p}',`), p);
  const pr = readFileSync(join(ROOT, 'js/views/ws-project.js'), 'utf8');
  assert.ok(pr.includes("import('./project-detail.js')"), 'an order id on /projects/:id opens the order page');
  const cmd = readFileSync(join(ROOT, 'js/components/command.js'), 'utf8');
  for (const tp of ['project', 'document', 'folder', 'file', 'task']) assert.ok(cmd.includes(`'${tp}'`), 'search finds ' + tp);
  assert.ok(cmd.includes('highlight(') && cmd.includes('WS.search('), 'highlight + server search through the API');
  const doc = readFileSync(join(ROOT, 'js/views/ws-doc.js'), 'utf8');
  assert.ok(doc.includes('sanitizeHtml(body.innerHTML)') && doc.includes("base: doc.updated_at"), 'sanitized saves with conflict detection');
  const san = readFileSync(join(ROOT, 'js/core/ws-sanitize.js'), 'utf8');
  for (const bad of ['script', 'iframe', 'style']) assert.ok(san.includes(`'${bad}'`), 'sanitizer drops ' + bad);
  const h = readFileSync(join(ROOT, 'index.html'), 'utf8');
  assert.ok(h.indexOf('css/ws3.css') > h.indexOf('css/workspace.css'), 'workspace layer after the Phase 2 layer');
});


// =====================================================================
// Phase 4.1 — zero-budget AI infrastructure
// =====================================================================
const OL = await import('../js/core/ollama.js');
const AR = await import('../js/core/ai-router.js');

test('Phase 4.1 local AI: only loopback addresses, model list, thinking tags', () => {
  assert.equal(OL.normalizeUrl('http://localhost:11434/'), 'http://localhost:11434');
  assert.equal(OL.normalizeUrl('http://127.0.0.1:8080'), 'http://127.0.0.1:8080');
  for (const bad of ['http://evil.com:11434', 'http://localhost.evil.com', 'http://192.168.1.5:11434', 'http://localhost:11434/api', 'javascript:alert(1)', 'http://localhost:99999'])
    assert.equal(OL.normalizeUrl(bad), null, bad);
  const m = OL.parseModels({ models: [{ name: 'qwen2.5:7b', size: 4.7e9, details: { family: 'qwen2', parameter_size: '7.6B', quantization_level: 'Q4_K_M' } }, { name: 'llava:7b', details: { families: ['llama', 'clip'] } }] });
  assert.deepEqual(m.map((x) => [x.name, x.family, x.vision]), [['llava:7b', 'Llama', true], ['qwen2.5:7b', 'Qwen', false]]);
  assert.equal(OL.stripThinking('<think>plan</think>\nAnswer'), 'Answer');
  const src = readFileSync(join(ROOT, 'js/core/ollama.js'), 'utf8');
  assert.ok(!/apiKey|api_key|Authorization/.test(src), 'no keys in the local client');
});

test('Phase 4.1 browser router: local only when allowed, never for images, honest when offline', () => {
  assert.equal(AR.classify({ mode: 'chat', message: 'Привет' }), 'simple');
  assert.equal(AR.classify({ mode: 'create', outputType: 'code', message: 'x' }), 'complex');
  assert.equal(AR.chooseTarget({ routing: 'auto', localReady: true, tier: 'simple' }).target, 'local');
  assert.equal(AR.chooseTarget({ routing: 'auto', localReady: true, tier: 'complex' }).target, 'server');
  assert.equal(AR.chooseTarget({ routing: 'auto', localReady: true, tier: 'simple', web: true }).target, 'server');
  assert.equal(AR.chooseTarget({ routing: 'local', localReady: false }).target, 'none', 'never silently to the cloud');
  assert.equal(AR.chooseTarget({ routing: 'local', localReady: true, mode: 'moodboard' }).reason, 'local_no_vision');
  assert.equal(AR.chooseTarget({ routing: 'platform', localReady: true, tier: 'simple' }).target, 'server');
  const srv = readFileSync(join(ROOT, 'supabase/functions/_shared/ai-router.ts'), 'utf8');
  assert.ok(srv.includes("if (o.mode === 'chat' && !o.web && len <= r.simple_max_chars && hist <= 4000) return 'simple';"), 'browser classify mirrors the server');
});

test('Phase 4.1 cost protection: server-only keys, encrypted BYOK, atomic credits, no paid fallback', () => {
  const sql = readFileSync(join(ROOT, 'supabase/migrations/20261128000003_ai_infra.sql'), 'utf8');
  assert.ok(!/create policy [^\n]* on public\.ai_user_keys/.test(sql), 'ai_user_keys has no policy → not readable from the browser');
  assert.ok(sql.includes("on conflict (request_id, kind) where request_id is not null do nothing") && sql.includes('credits >= p_amount'), 'credits: once per request, never below zero');
  assert.ok(sql.includes('spent_usd + p_amount <= p_limit'), 'budget reservation is atomic');
  assert.ok(sql.includes('not exists (select 1 from public.ai_providers where paid) as nothing_paid_by_default'));
  const fn = readFileSync(join(ROOT, 'supabase/functions/ai-chat/index.ts'), 'utf8');
  assert.ok(fn.includes("db.rpc('ai_credit_spend'") && fn.includes("db.rpc('ai_budget_reserve'") && fn.includes("db.rpc('ai_credit_refund'"));
  assert.ok(fn.includes('const reservePlatform = async') && fn.includes('if (platformReserved) await refund(db, uid, day);'), 'daily allowance only for platform calls, refunded on failure');
  assert.ok(fn.includes("encryptKey(key, uid + ':' + provider, secret)") && !/ciphertext[^\n]*return \[\{/.test(fn), 'keys are encrypted and never returned');
  const router = readFileSync(join(ROOT, 'supabase/functions/_shared/ai-router.ts'), 'utf8');
  assert.ok(router.includes('list = list.filter((c, i) => !c.paid || i === 0);'), 'paid model only as the first choice');
  for (const f of ['js/views/ai-providers.js', 'js/views/ai.js', 'js/core/ollama.js']) {
    const s = readFileSync(join(ROOT, f), 'utf8');
    assert.ok(!/(localStorage|sessionStorage)\.setItem\([^)]*(api_?key|apikey|secret|token|body\.key)/i.test(s), f + ': API keys are never put into browser storage');
  }
  const h = readFileSync(join(ROOT, 'index.html'), 'utf8');
  const csp = /connect-src ([^;]+);/.exec(h)[1];
  assert.ok(csp.includes('http://localhost:*') && !/(^|\s)http:(\s|$)|\bhttp:\/\/\*/.test(csp), 'only loopback http is allowed for Ollama');
  const dash = readFileSync(join(ROOT, 'supabase/dashboard/ai-chat.ts'), 'utf8');
  assert.ok(dash.includes('export function planRoute') && dash.includes('export async function callOpenAI'), 'dashboard copy contains the router and adapters');
});


// =====================================================================
// Phase 4.3 — live activity timeline (honest, stage-based, no fabricated progress)
// =====================================================================
test('Phase 4.3 activity timeline: only real server stages are shown, never predicted ones', () => {
  const src = readFileSync(join(ROOT, 'js/components/ai-tools.js'), 'utf8');
  // the old implementation predicted a fixed per-specialist stage plan and could mark a stage the server never
  // reported (e.g. 'prompting' for a presentation task) as "done" once the task finished — that is exactly the
  // fabricated-progress bug this guards against.
  assert.ok(!src.includes('STAGE_PLAN'), 'no predicted per-specialist stage plan — only task.stages (real server events) drive the timeline');
  assert.ok(src.includes('const seen = (task.stages || []).map'), 'timeline is built from the real task.stages array');
  assert.ok(src.includes("status = !isLast ? 'done' : st === 'error' ? 'error' : st === 'cancelled' ? 'error' : running ? 'now' : 'done'"),
    'every stage but the last one is already done; the last is now/done/error depending on real task status');
});
test('Phase 4.3 fmtElapsed: readable elapsed-time formatting with correct thresholds', () => {
  const src = readFileSync(join(ROOT, 'js/components/ai-tools.js'), 'utf8');
  assert.ok(src.includes("export const fmtElapsed = (ms) => (ms < 1000 ? '<1 \u0441' : ms < 60000 ? Math.round(ms / 1000) + ' \u0441' : Math.round(ms / 60000) + ' \u043c\u0438\u043d');"),
    'fmtElapsed keeps its documented <1с / Nс / Nмин thresholds (sub-second, sub-minute, minutes)');
});
test('Phase 4.3 right panel: context shown for a real signal, never an empty always-on panel', () => {
  const src = readFileSync(join(ROOT, 'js/views/ai.js'), 'utf8');
  assert.ok(src.includes("meaningful = specialist !== 'general' || selection.source !== 'auto' || atts.length > 0 || srcItems.length > 0 || taskMsgs.length > 0"),
    'the panel auto-opens only when there is something real to show (model/specialist/attachments/sources/tasks), never unconditionally');
  assert.ok(src.includes("ctxOverride = !root.classList.contains('has-ctx')"), 'the header toggle can still force it open or closed regardless of content');
});
