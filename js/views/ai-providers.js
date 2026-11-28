// =====================================================================
// AF STUDIO Phase 4.1 — «Модели и провайдеры AI» (#/ai-settings)
// Where AF AI answers come from: routing mode, the user's local Ollama, AF STUDIO cloud providers (with their
// real status), the user's own API keys (BYOK), plan limits, credits and the request history.
// Keys are sent once to the server, checked there with the provider and stored encrypted — the browser
// never gets them back (only the last 4 characters).
// =====================================================================
import { t, getLang } from '../core/i18n.js';
import { fmtPct } from '../core/ai-usage.js';
import { html, icon, toast, modal, confirmDialog, fmtRelative, fmtDateTime, skeleton, setBusy, $, $$ } from '../core/ui.js';
import { supabase, callFunction } from '../lib/supabase.js';
import { auth } from '../core/auth.js';
import { getLocal, setLocal, testConnection, chat as localChat, normalizeUrl, fmtBytes } from '../core/ollama.js';
import { ROUTINGS } from '../core/ai-router.js';
import { mountUsage } from '../components/usage-meter.js';
import { loadModels } from '../components/ai-tools.js';

const PNAME = { gemini: 'Google Gemini', groq: 'Groq', openrouter: 'OpenRouter', openai: 'OpenAI', anthropic: 'Anthropic', pollinations: 'Pollinations', ollama_hosted: 'AF STUDIO Ollama', ollama_local: 'Ollama' };
const KEY_HELP = { gemini: 'https://aistudio.google.com/app/apikey', groq: 'https://console.groq.com/keys', openrouter: 'https://openrouter.ai/settings/keys', openai: 'https://platform.openai.com/api-keys' };
const errKey = (code) => { const k = 'ax4.err.' + (code || 'generic'); return t(k) === k ? (t('errors.' + code) === 'errors.' + code ? t('errors.generic') : t('errors.' + code)) : t(k); };
const errText = (e) => errKey(e?.code) + (e?.detail ? ` [${String(e.detail).slice(0, 120)}]` : '');

export async function render(el) {
  const uid = auth.user.id;
  let info = null; let local = getLocal(uid); let busyTest = false;
  el.innerHTML = String(html`
    <header class="af-page-head wx-page-head"><div><h2>${t('ax4.title')}</h2><p>${t('ax4.sub')}</p></div>
      <a class="wx-btn" href="#/ai">${icon('ai')}<span>AF AI</span></a></header>
    <div class="ai4">
      <section class="ai4-status" data-status>${skeleton(1, 'af-skel-row')}</section>
      <section class="ai4-sec" aria-labelledby="ai4-u"><header><h3 id="ai4-u">${t('usage.dailyTitle')}</h3><p>${t('usage.platformOnly')}</p></header><div data-usage5></div></section>
      <section class="ai4-sec" aria-labelledby="ai4-d"><header><h3 id="ai4-d">${t('ax5.sDefaults')}</h3><p>${t('ax5.sDefaultsSub')}</p></header><div data-defaults></div></section>
      <section class="ai4-sec" aria-labelledby="ai4-w"><header><h3 id="ai4-w">${t('ax5.sSearch')}</h3><p>${t('ax5.sSearchSub')}</p></header><div data-search5>${skeleton(1, 'af-skel-row')}</div></section>
      <section class="ai4-sec" aria-labelledby="ai4-r"><header><h3 id="ai4-r">${t('ax4.routing')}</h3><p>${t('ax4.routingSub')}</p></header><div data-routing>${skeleton(2, 'af-skel-row')}</div></section>
      <section class="ai4-sec" aria-labelledby="ai4-l"><header><h3 id="ai4-l">${t('ax4.local')}</h3><p>${t('ax4.localSub')}</p></header><div data-local></div></section>
      <section class="ai4-sec" aria-labelledby="ai4-c"><header><h3 id="ai4-c">${t('ax4.cloud')}</h3><p>${t('ax4.cloudSub')}</p></header><div data-cloud>${skeleton(2, 'af-skel-row')}</div></section>
      <section class="ai4-sec" aria-labelledby="ai4-k"><header><h3 id="ai4-k">${t('ax4.byok')}</h3><p>${t('ax4.byokSub')}</p></header><div data-keys>${skeleton(2, 'af-skel-row')}</div></section>
      <section class="ai4-sec" aria-labelledby="ai4-h"><header><h3 id="ai4-h">${t('ax4.history')}</h3><p>${t('ax4.historySub')}</p></header><div data-history>${skeleton(2, 'af-skel-row')}</div></section>
    </div>`);

  async function load() {
    try { info = await callFunction('ai-chat', { action: 'providers' }); }
    catch (e) { info = null; $('[data-cloud]', el).innerHTML = String(html`<p class="wxo-note">${t('ax4.loadError')} [${e.code || ''}${e.detail ? ': ' + e.detail : ''}]</p>`); }
    if (!el.isConnected) return;
    paintAll();
  }
  function paintAll() { paintStatus(); paintRouting(); paintLocal(); paintCloud(); paintKeys(); paintHistory(); paintDefaults(); paintSearch(); }
  // ------------------------------------------------ Phase 4.2: percentage usage, default reasoning level, search services
  const stopUsage = mountUsage($('[data-usage5]', el), { variant: 'full', extended: () => true });
  window.addEventListener('hashchange', stopUsage, { once: true });
  async function paintDefaults() {
    const box = $('[data-defaults]', el); if (!box || box.dataset.done) return; box.dataset.done = '1';
    const { data } = await supabase.from('ai_user_settings').select('reasoning').eq('user_id', uid).maybeSingle().then((r) => r, () => ({ data: null }));
    const cur = data?.reasoning || 'normal';
    box.innerHTML = String(html`<label class="af-field"><span>${t('ax5.sLevel')}</span><select class="ws-select" data-lvl>${['low', 'normal', 'medium', 'high', 'max'].map((l) => html`<option value="${l}" ${cur === l ? 'selected' : ''}>${t('ax5.lvl.' + l)} — ${t('ax5.lvlHint.' + l)}</option>`)}</select></label>
      <p class="ai4-small">${t('ax5.lvlPrivacy')}</p>`);
    $('[data-lvl]', box).addEventListener('change', async (e) => {
      const { error } = await supabase.from('ai_user_settings').upsert({ user_id: uid, reasoning: e.target.value });
      if (error) toast(t('ax4.saveError') + (/reasoning/.test(error.message || '') ? '' : ' [' + error.message + ']'), 'err'); else { try { localStorage.setItem('af.ai.lvl.' + uid, e.target.value); } catch (_) { /* noop */ } toast(t('ax5.sSaved'), 'ok', 1500); }
    });
  }
  async function paintSearch() {
    const box = $('[data-search5]', el); if (!box) return;
    const cat = await loadModels().catch(() => null);
    const list = cat?.search || [];
    box.innerHTML = String(list.length ? html`<ul class="ai5-list">${list.map((e) => html`<li><span class="ai5-dot ai5-dot--ok"></span> ${e.id === 'gemini_native' ? 'Google (Gemini)' : e.id} · <em class="mp-cost mp-cost--${e.cost}">${t('ax5.cost.' + (e.cost === 'free_tier' ? 'free_tier' : e.cost === 'paid' ? 'paid' : 'free'))}</em></li>`)}</ul>`
      : html`<p class="wxo-note">${cat?.error ? t('ax5.notInstalled') : t('ax5.sSearchNone')}</p>`);
  }

  // ------------------------------------------------ summary line
  function paintStatus() {
    const box = $('[data-status]', el);
    const cloud = info?.providers?.filter((p) => p.enabled && p.available && !(p.status?.cooldown_until && Date.parse(p.status.cooldown_until) > Date.now())) || [];
    const keys = (info?.keys || []).filter((k) => k.status === 'ok');
    const d = info?.daily;
    const item = (ok, label, sub) => html`<div class="ai4-pill ${ok ? 'is-ok' : 'is-off'}"><i></i><span><b>${label}</b><small>${sub}</small></span></div>`;
    box.innerHTML = String(html`
      ${item(cloud.length > 0 && info?.enabled, t('ax4.st.cloud'), info ? (info.enabled ? (cloud.length ? cloud.map((p) => PNAME[p.id] || p.label).join(', ') : t('ax4.st.cloudNone')) : t('ax4.st.disabled')) : '—')}
      ${item(local.enabled && local.connected && !!local.model, t('ax4.st.local'), local.enabled ? (local.connected ? (local.model || t('ax4.st.noModel')) : t('ax4.st.notConnected')) : t('ax4.st.off'))}
      ${item(keys.length > 0, t('ax4.st.keys'), keys.length ? keys.map((k) => PNAME[k.provider] || k.provider).join(', ') : t('ax4.st.none'))}
      ${d ? html`<div class="ai4-pill is-meter"><span><b>${d.unlimited ? t('usage.unlimited') : t('usage.pctUsed', { p: fmtPct(d.percent_used ?? d.percent, getLang()) })}</b><small>${info.plan?.label || 'Free'}${info.credits > 0 ? ' · ' + t('ax4.credits', { n: Number(info.credits).toFixed(2) }) : ''}</small></span><span class="ai4-bar"><i style="--p:${d.unlimited ? 0 : Math.round(d.percent_used ?? d.percent)}%"></i></span></div>` : ''}`);
  }

  // ------------------------------------------------ routing
  function paintRouting() {
    const box = $('[data-routing]', el);
    const s = info?.settings || { routing: 'auto', allow_fallback: true, byok_in_auto: false, preferred_provider: null, preferred_model: null };
    if (info && !info.installed) { box.innerHTML = String(html`<p class="wxo-note">${icon('lock')}<span>${t('ax4.notInstalled')}</span></p>`); return; }
    const models = (info?.providers || []).filter((p) => p.enabled && p.available).flatMap((p) => p.models.map((m) => ({ p: p.id, m: m.id })));
    const keyModels = (info?.keys || []).filter((k) => k.status === 'ok' && k.model).map((k) => ({ p: k.provider, m: k.model, own: true }));
    const pref = s.preferred_provider ? s.preferred_provider + '|' + (s.preferred_model || '') : '';
    box.innerHTML = String(html`
      <div class="ai4-modes" role="radiogroup" aria-label="${t('ax4.routing')}">${ROUTINGS.map((r) => html`<label class="ai4-mode ${s.routing === r ? 'is-on' : ''}">
        <input type="radio" name="routing" value="${r}" ${s.routing === r ? 'checked' : ''} /><b>${t('ax4.r.' + r)}</b><small>${t('ax4.r.' + r + 'Hint')}</small></label>`)}</div>
      <div class="ai4-rows">
        <label class="af-switch"><span>${t('ax4.allowFallback')}<small>${t('ax4.allowFallbackHint')}</small></span><input type="checkbox" data-s="allow_fallback" ${s.allow_fallback ? 'checked' : ''} /></label>
        <label class="af-switch"><span>${t('ax4.byokInAuto')}<small>${t('ax4.byokInAutoHint')}</small></span><input type="checkbox" data-s="byok_in_auto" ${s.byok_in_auto ? 'checked' : ''} ${info?.byok_available ? '' : 'disabled'} /></label>
        <label class="ai4-field"><span>${t('ax4.preferred')}<small>${t('ax4.preferredHint')}</small></span>
          <select class="ws-select" data-pref><option value="">${t('ax4.preferredAuto')}</option>
            ${[...models, ...keyModels].map((x) => html`<option value="${x.p}|${x.m}" ${pref === x.p + '|' + x.m ? 'selected' : ''}>${PNAME[x.p] || x.p} · ${x.m}${x.own ? ' · ' + t('ax4.ownKey') : ''}</option>`)}</select></label>
      </div>`);
    const save = async (patch) => {
      const row = { user_id: uid, routing: s.routing, allow_fallback: s.allow_fallback, byok_in_auto: s.byok_in_auto, preferred_provider: s.preferred_provider, preferred_model: s.preferred_model, ...patch };
      const { error } = await supabase.from('ai_user_settings').upsert(row);
      if (error) { toast(t('ax4.saveError') + ' [' + (error.message || '').slice(0, 100) + ']', 'err', 6000); paintRouting(); return; }
      Object.assign(s, patch); if (info) info.settings = s;
      toast(t('common.saved'), 'ok', 1200); paintRouting(); paintStatus();
    };
    $$('[name=routing]', box).forEach((r) => r.addEventListener('change', () => {
      if (r.value === 'local' && !(local.enabled && local.connected && local.model)) toast(t('ax4.localFirst'), 'info', 6000);
      if (r.value === 'byok' && !(info?.keys || []).some((k) => k.status === 'ok')) toast(t('ax4.byokFirst'), 'info', 6000);
      save({ routing: r.value });
    }));
    $$('[data-s]', box).forEach((c) => c.addEventListener('change', () => save({ [c.dataset.s]: c.checked })));
    $('[data-pref]', box).addEventListener('change', (e) => { const [pp, mm] = e.target.value.split('|'); save({ preferred_provider: pp || null, preferred_model: mm || null }); });
  }

  // ------------------------------------------------ local Ollama
  function paintLocal() {
    const box = $('[data-local]', el);
    box.innerHTML = String(html`
      <div class="ai4-rows">
        <label class="af-switch"><span>${t('ax4.localEnable')}<small>${t('ax4.localEnableHint')}</small></span><input type="checkbox" data-l-on ${local.enabled ? 'checked' : ''} /></label>
        <div class="ai4-field ai4-field--row"><span>${t('ax4.localUrl')}<small>${t('ax4.localUrlHint')}</small></span>
          <div class="af-row"><input class="af-input ai4-url" data-l-url value="${local.url}" spellcheck="false" autocomplete="off" />
            <button type="button" class="wx-btn" data-l-test>${icon('refresh')}<span>${t('ax4.test')}</span></button></div></div>
        <div class="ai4-conn ${local.connected ? 'is-ok' : local.checked_at ? 'is-err' : ''}" data-l-state>${connText()}</div>
      </div>
      ${local.models.length ? html`<div class="ai4-models" role="radiogroup" aria-label="${t('ax4.localModels')}">
        <p class="wxo-label">${t('ax4.localModels')} · ${local.models.length}</p>
        ${local.models.map((m) => html`<label class="ai4-model ${local.model === m.name ? 'is-on' : ''}"><input type="radio" name="lmodel" value="${m.name}" ${local.model === m.name ? 'checked' : ''} />
          <span><b>${m.name}</b><small>${[m.family, m.params, m.quant, fmtBytes(m.size), m.vision ? t('ax4.vision') : ''].filter(Boolean).join(' · ')}</small></span></label>`)}
        <div class="af-row ai4-acts"><label class="ai4-field ai4-field--inline"><span>${t('ax4.timeout')}</span><select class="ws-select" data-l-timeout>${[60, 120, 300, 600].map((s) => html`<option value="${s}" ${local.timeout === s ? 'selected' : ''}>${s} ${t('ax4.sec')}</option>`)}</select></label>
          <button type="button" class="wx-btn" data-l-try ${local.model ? '' : 'disabled'}>${icon('send')}<span>${t('ax4.tryPrompt')}</span></button></div>
        <pre class="ai4-try" data-l-out hidden></pre>
      </div>` : ''}
      <details class="ai4-help"><summary>${t('ax4.howTo')}</summary>
        <ol>
          <li>${t('ax4.h1')} <a class="af-link" href="https://ollama.com/download" target="_blank" rel="noopener noreferrer">ollama.com/download</a></li>
          <li>${t('ax4.h2')}<pre>ollama pull qwen2.5:7b
ollama pull gemma3:4b</pre></li>
          <li>${t('ax4.h3', { origin: location.origin })}
            <pre>Windows (PowerShell):  setx OLLAMA_ORIGINS "${location.origin}"
macOS:                 launchctl setenv OLLAMA_ORIGINS "${location.origin}"
Linux (systemd):       Environment="OLLAMA_ORIGINS=${location.origin}"</pre>${t('ax4.h3b')}</li>
          <li>${t('ax4.h4')}</li>
        </ol>
        <p class="wxo-note wxo-note--small">${icon('lock')}<span>${t('ax4.localPrivacy')}</span></p>
      </details>`);
    $('[data-l-on]', box).addEventListener('change', (e) => { local = setLocal(uid, { enabled: e.target.checked }); paintStatus(); if (e.target.checked && !local.connected) runTest(); });
    $('[data-l-url]', box).addEventListener('change', (e) => {
      const u = normalizeUrl(e.target.value);
      if (!u) { toast(t('ax4.err.local_bad_url'), 'err', 6000); e.target.value = local.url; return; }
      local = setLocal(uid, { url: u, connected: false, models: [] }); paintLocal(); paintStatus();
    });
    $('[data-l-test]', box).addEventListener('click', runTest);
    $$('[name=lmodel]', box).forEach((r) => r.addEventListener('change', () => { local = setLocal(uid, { model: r.value }); paintLocal(); paintStatus(); toast(t('ax4.modelChosen', { m: r.value }), 'ok', 1600); }));
    $('[data-l-timeout]', box)?.addEventListener('change', (e) => { local = setLocal(uid, { timeout: +e.target.value }); });
    $('[data-l-try]', box)?.addEventListener('click', tryPrompt);
  }
  function connText() {
    if (!local.checked_at) return t('ax4.notChecked');
    if (local.connected) return t('ax4.connected', { v: local.version || '?', n: local.models.length, when: fmtRelative(local.checked_at) });
    return errKey(local.last_code || 'local_unreachable') + (local.last_code === 'local_unreachable' ? ' ' + t('ax4.unreachableHint', { origin: location.origin }) : '');
  }
  async function runTest() {
    if (busyTest) return; busyTest = true;
    const btn = $('[data-l-test]', el); setBusy(btn, true, t('ax4.testing'));
    const r = await testConnection(local.url);
    const keep = r.models.some((m) => m.name === local.model) ? local.model : (r.models[0]?.name || '');
    local = setLocal(uid, { connected: r.ok && r.models.length > 0, version: r.version || '', models: r.models, model: keep, checked_at: Date.now(), last_code: r.code || null });
    busyTest = false; setBusy(btn, false);
    paintLocal(); paintStatus();
    toast(r.ok ? (r.models.length ? t('ax4.testOk', { n: r.models.length }) : t('ax4.err.local_no_models')) : errKey(r.code), r.ok && r.models.length ? 'ok' : 'err', 6000);
  }
  async function tryPrompt() {
    const out = $('[data-l-out]', el); const btn = $('[data-l-try]', el);
    out.hidden = false; out.textContent = '…'; setBusy(btn, true, t('ax4.generating'));
    const t0 = Date.now();
    try {
      const r = await localChat({ url: local.url, model: local.model, messages: [{ role: 'user', content: t('ax4.tryText') }], maxTokens: 120, timeoutSec: local.timeout, onToken: (x) => { out.textContent = x; } });
      out.textContent = r.text + `\n\n— ${local.model} · ${((Date.now() - t0) / 1000).toFixed(1)} ${t('ax4.sec')} · ${r.tokensOut} tok`;
    } catch (e) { out.textContent = errText(e); }
    setBusy(btn, false);
  }

  // ------------------------------------------------ AF STUDIO cloud
  function paintCloud() {
    const box = $('[data-cloud]', el); if (!info) return;
    const plan = info.plan || {};
    const list = (info.providers || []).filter((p) => p.id !== 'openai' || p.enabled);
    const state = (p) => {
      if (!info.enabled) return ['off', t('ax4.st.disabled')];
      if (!p.enabled) return ['off', t('ax4.ps.off')];
      if (!p.available) return ['off', t('ax4.ps.noKey')];
      if (p.status?.cooldown_until && Date.parse(p.status.cooldown_until) > Date.now()) return ['warn', t('ax4.ps.cooldown', { when: fmtDateTime(p.status.cooldown_until) })];
      if (!p.models.length) return ['warn', t('ax4.ps.noModels')];
      return ['ok', p.status?.last_ok_at ? t('ax4.ps.okWhen', { when: fmtRelative(p.status.last_ok_at) }) : t('ax4.ps.ready')];
    };
    box.innerHTML = String(html`
      <div class="ai4-plan"><b>${t('ax4.plan', { plan: plan.label || 'Free' })}</b>
        <span>${t('ax4.planDaily', { n: plan.daily_requests ?? '—' })} · ${t('ax4.planMinute', { n: plan.per_minute ?? '—' })} · ${t('ax4.planTier.' + (plan.max_tier || 'complex'))}</span>
        <span>${plan.allow_paid ? t('ax4.planPaid', { n: Number(info.credits || 0).toFixed(2) }) : t('ax4.planFreeOnly')}</span></div>
      <div class="ws-list">${list.map((p) => { const [cls, txt] = state(p); return html`<div class="ws-row ai4-prov">
        <span class="ws-row__main"><span class="ai4-dot is-${cls}"></span><span class="ws-row__txt"><b>${PNAME[p.id] || p.label}${p.paid ? html` <em class="ai4-tag">${t('ax4.paid')}</em>` : html` <em class="ai4-tag is-free">${t('ax4.freeTier')}</em>`}</b>
          <small>${txt}${p.models.length ? ' · ' + p.models.map((m) => m.id + (m.vision ? ' (' + t('ax4.vision') + ')' : '') + (m.web ? ' (' + t('ax4.webShort') + ')' : '')).join(', ') : ''}</small></span></span></div>`; })}</div>
      <p class="wxo-note wxo-note--small">${icon('lock')}<span>${t('ax4.cloudNote')}</span></p>`);
  }

  // ------------------------------------------------ BYOK
  function paintKeys() {
    const box = $('[data-keys]', el); if (!info) return;
    if (!info.installed) { box.innerHTML = String(html`<p class="wxo-note">${t('ax4.notInstalled')}</p>`); return; }
    const avail = info.byok_available;
    box.innerHTML = String(html`
      <p class="ai4-warn">${icon('shield')}<span>${t('ax4.byokCost')}</span></p>
      ${avail ? '' : html`<p class="wxo-note">${icon('lock')}<span>${t(info.plan?.allow_byok === false ? 'ax4.byokPlan' : 'ax4.byokUnavailable')}</span></p>`}
      <div class="ws-list">${(info.key_providers || []).map((id) => { const k = (info.keys || []).find((x) => x.provider === id); return html`<div class="ws-row ai4-key">
        <span class="ws-row__main"><span class="ai4-dot is-${k ? (k.status === 'ok' ? 'ok' : 'err') : 'off'}"></span><span class="ws-row__txt"><b>${PNAME[id] || id}</b>
          <small>${k ? html`•••• ${k.last4}${k.model ? ' · ' + k.model : ' · ' + t('ax4.noModelChosen')}${k.status !== 'ok' ? ' · ' + t('ax4.keyStatus.' + k.status) : ''}${k.verified_at ? ' · ' + t('ax4.checked', { when: fmtRelative(k.verified_at) }) : ''}` : t('ax4.keyNone')}</small></span></span>
        ${k ? html`<button type="button" class="wx-btn" data-k-test="${id}">${t('ax4.test')}</button><button type="button" class="wx-btn" data-k-set="${id}">${t('ax4.replace')}</button>
          <button type="button" class="wx-icon wx-icon--sm" data-k-del="${id}" aria-label="${t('common.delete')}" title="${t('common.delete')}">${icon('trash')}</button>`
          : html`<button type="button" class="wx-btn" data-k-set="${id}" ${avail ? '' : 'disabled'}>${t('ax4.connect')}</button>`}</div>`; })}</div>`);
    $$('[data-k-set]', box).forEach((b) => b.addEventListener('click', () => keyDialog(b.dataset.kSet)));
    $$('[data-k-del]', box).forEach((b) => b.addEventListener('click', async () => {
      if (!(await confirmDialog(t('ax4.keyDelete'), t('ax4.keyDeleteText', { p: PNAME[b.dataset.kDel] }), { danger: true, okLabel: t('common.delete') }))) return;
      try { await callFunction('ai-chat', { action: 'key_delete', provider: b.dataset.kDel }); toast(t('ax4.keyDeleted'), 'ok', 1600); load(); } catch (e) { toast(errText(e), 'err', 6000); }
    }));
    $$('[data-k-test]', box).forEach((b) => b.addEventListener('click', async () => {
      setBusy(b, true);
      try { const r = await callFunction('ai-chat', { action: 'key_test', provider: b.dataset.kTest }); toast(t('ax4.keyOk', { n: r.models?.length || 0 }), 'ok', 3000); if (!(info.keys.find((k) => k.provider === b.dataset.kTest)?.model)) await chooseModel(b.dataset.kTest, r.models); }
      catch (e) { toast(errText(e), 'err', 7000); }
      setBusy(b, false); load();
    }));
  }
  async function keyDialog(provider) {
    const body = document.createElement('div');
    body.innerHTML = String(html`<p class="ai4-warn">${icon('shield')}<span>${t('ax4.byokCost')}</span></p>
      <label class="af-field"><span>${t('ax4.keyLabel', { p: PNAME[provider] })}</span><input type="password" data-key autocomplete="off" spellcheck="false" placeholder="${provider === 'gemini' ? 'AIza…' : provider === 'groq' ? 'gsk_…' : provider === 'openrouter' ? 'sk-or-…' : 'sk-…'}" /></label>
      <p class="af-muted ai4-small">${t('ax4.keyWhere')} <a class="af-link" href="${KEY_HELP[provider]}" target="_blank" rel="noopener noreferrer">${KEY_HELP[provider].replace('https://', '')}</a></p>
      <p class="af-muted ai4-small">${icon('lock')} ${t('ax4.keySecurity')}</p>`);
    const res = await modal({
      title: t('ax4.keyTitle', { p: PNAME[provider] }), body, size: 'sm',
      actions: [{ label: t('common.cancel'), value: null }, {
        label: t('ax4.keySave'), primary: true,
        onClick: async (b, close, btn) => {
          const inp = $('[data-key]', b); const key = inp.value.trim(); if (!key) return false;
          setBusy(btn, true, t('ax4.testing'));
          try { const r = await callFunction('ai-chat', { action: 'key_save', provider, key }); inp.value = ''; close(r); }
          catch (e) { setBusy(btn, false); toast(errText(e), 'err', 8000); }
          return false;
        },
      }],
    });
    if (!res) return;
    toast(t('ax4.keySaved', { n: res.models?.length || 0 }), 'ok', 3000);
    await chooseModel(provider, res.models || []);
    load();
  }
  async function chooseModel(provider, models) {
    if (!models?.length) return;
    const body = document.createElement('div');
    body.innerHTML = String(html`<label class="af-field"><span>${t('ax4.pickModel')}</span><input class="af-input" list="ai4-ml" data-m placeholder="${models[0]}" />
      <datalist id="ai4-ml">${models.map((m) => html`<option value="${m}"></option>`)}</datalist></label><p class="af-muted ai4-small">${t('ax4.pickModelHint', { n: models.length })}</p>`);
    const model = await modal({ title: PNAME[provider], body, size: 'sm', actions: [{ label: t('ax4.later'), value: null }, { label: t('common.save'), primary: true, onClick: (b, close) => { const v = $('[data-m]', b).value.trim() || models[0]; close(v); return false; } }] });
    if (!model) return;
    try { await callFunction('ai-chat', { action: 'key_model', provider, model }); toast(t('ax4.modelChosen', { m: model }), 'ok', 1600); } catch (e) { toast(errText(e), 'err', 6000); }
  }

  // ------------------------------------------------ history
  function paintHistory() {
    const box = $('[data-history]', el); if (!info) return;
    const rows = info.history || [];
    box.innerHTML = String(rows.length ? html`<div class="af-table-wrap"><table class="af-table ai4-table"><thead><tr><th>${t('ax4.hWhen')}</th><th>${t('ax4.hSource')}</th><th>${t('ax4.hModel')}</th><th class="ws-hide-s">${t('ax4.hTokens')}</th><th class="ws-hide-s">${t('ax4.hCost')}</th><th>${t('ax4.hStatus')}</th></tr></thead>
      <tbody>${rows.map((r) => html`<tr><td title="${fmtDateTime(r.created_at)}">${fmtRelative(r.created_at)}</td><td>${t('ax4.src.' + r.source)}</td><td>${PNAME[r.provider] || r.provider}${r.model ? html`<small> · ${r.model}</small>` : ''}${r.fallback_from ? html`<small> · ${t('ax4.insteadOf', { p: r.fallback_from })}</small>` : ''}</td>
        <td class="ws-hide-s">${r.tokens_in || r.tokens_out ? `${r.tokens_in || 0} / ${r.tokens_out || 0}` : '—'}</td><td class="ws-hide-s">${r.cost_usd == null ? (r.source === 'platform' || r.source === 'hosted' ? t('ax4.costUnknown') : '—') : '$' + Number(r.cost_usd).toFixed(4)}</td>
        <td>${r.status === 'ok' ? html`<span class="ai4-ok">OK</span>` : html`<span class="ai4-errt" title="${r.error_code || ''}">${errKey(r.error_code)}</span>`}</td></tr>`)}</tbody></table></div>`
      : html`<p class="wxo-note">${t('ax4.noHistory')}</p>`);
  }

  paintLocal();
  const onLocal = () => { local = getLocal(uid); };
  window.addEventListener('af:local-ai', onLocal);
  await load();
  if (local.enabled && (!local.checked_at || Date.now() - local.checked_at > 10 * 60_000)) runTest();
  return () => window.removeEventListener('af:local-ai', onLocal);
}
