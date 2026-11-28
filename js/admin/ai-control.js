// =====================================================================
// AF ADMIN — AI Control Center (Phase 4.2). Replaces the Phase 4.1 AI page.
// Sections: Overview · Providers · Model catalog · Specialists · Routing · Usage & limits · Security.
// Every number comes from the database / server (no invented statistics). Keys are never shown — only whether
// the Edge secret exists. Every setting saves to a real table that the ai-chat function reads on each request.
// =====================================================================
import { html, toast, fmtDateTime, fmtRelative, errorState, $, $$, setBusy, modal, confirmDialog } from '../core/ui.js';
import { supabase, callFunction } from '../lib/supabase.js';
import { t } from '../core/i18n.js';
import { a } from './i18n.js';

const TABS = ['overview', 'providers', 'models', 'specialists', 'routing', 'usage', 'security'];
const TIERS = ['simple', 'medium', 'complex'];
const LEVELS = ['low', 'normal', 'medium', 'high', 'max'];
const SPECS = ['general', 'presentation', 'website', 'image', 'document', 'spreadsheet', 'research', 'coding'];
const SPEC_NEEDS = { image: { image_gen: true }, website: { code: true }, coding: { code: true }, research: { tools: true } };
const x = (k, v) => t('ax5a.' + k, v);
const num = (v) => (v === '' || v == null ? null : Number(v));
const money = (v) => (v == null ? '—' : '$' + Number(v).toFixed(Number(v) < 1 ? 4 : 2));
const pName = (id) => ({ gemini: 'Gemini', groq: 'Groq', openrouter: 'OpenRouter', openai: 'OpenAI', anthropic: 'Anthropic', pollinations: 'Pollinations', ollama_hosted: 'Ollama (hosted)' }[id] || id);
const ok = (b) => html`<span class="ai5-dot ai5-dot--${b ? 'ok' : 'off'}" aria-hidden="true"></span>`;
const fail = (e) => (e?.message || e?.code || String(e || '')).slice(0, 200);

export async function render(el) {
  const { data: s, error } = await supabase.from('ai_settings').select('*').eq('id', 1).maybeSingle();
  if (error || !s) { el.innerHTML = String(errorState(error?.message)); return; }
  const st = { tab: (location.hash.match(/[?&]tab=(\w+)/) || [])[1] || 'overview', s, status: null, providers: [], models: [], specialists: [], routing: null, plans: [], engines: [], v42: true };
  async function load() {
    const [prov, rout, plans, mods, sp, se] = await Promise.all([
      supabase.from('ai_providers').select('*').order('priority'), supabase.from('ai_routing').select('*').eq('id', 1).maybeSingle(), supabase.from('ai_plans').select('*').order('daily_requests'),
      supabase.from('ai_models').select('*').order('provider').limit(5000), supabase.from('ai_specialists').select('*'), supabase.from('ai_search_engines').select('*').order('priority'),
    ]);
    st.v42 = !mods.error && !sp.error && !se.error; st.installed = !prov.error;
    st.providers = prov.data || []; st.routing = rout.data; st.plans = plans.data || []; st.models = mods.data || []; st.engines = se.data || [];
    st.specialists = SPECS.map((id) => (sp.data || []).find((r) => r.id === id) || { id, enabled: true, reasoning: 'normal', web: 'user' });
    try { st.status = await callFunction('ai-chat', { action: 'admin_status' }); } catch (e) { st.status = { error: e.code || 'error' }; }
  }
  await load();
  el.innerHTML = String(html`<div class="ai5">
    ${!st.installed || !st.v42 ? html`<p class="ai4-warn">${x('needMigration')}</p>` : ''}
    <nav class="ai5-tabs" role="tablist">${TABS.map((k) => html`<button type="button" role="tab" data-tab="${k}">${x('tab.' + k)}</button>`)}</nav>
    <section class="ai5-body" data-body></section></div>`);
  const bodyEl = $('[data-body]', el);
  const go = (k) => { st.tab = TABS.includes(k) ? k : 'overview'; $$('[data-tab]', el).forEach((b) => { b.classList.toggle('is-on', b.dataset.tab === st.tab); b.setAttribute('aria-selected', String(b.dataset.tab === st.tab)); }); paint(); };
  $$('[data-tab]', el).forEach((b) => b.addEventListener('click', () => go(b.dataset.tab)));
  const avail = (id) => st.status?.providers?.find((p) => p.id === id)?.available;
  const health = (id) => (st.status?.status || []).find((r) => r.provider === id);
  const section = (title, sub, inner) => html`<article class="af-card ai5-card"><h3 class="af-h3">${title}</h3>${sub ? html`<p class="af-muted ai4-small">${sub}</p>` : ''}${inner}</article>`;
  const saveBtn = () => html`<button type="submit" class="af-btn af-btn--primary">${a('save')}</button>`;
  async function save(btn, fn, okMsg = a('saved')) {
    setBusy(btn, true);
    try { const r = await fn(); if (r?.error) throw r.error; toast(okMsg, 'ok'); return true; } catch (e) { toast(x('saveFailed') + ': ' + fail(e), 'err', 9000); return false; } finally { setBusy(btn, false); }
  }

  // =================================================================== OVERVIEW
  async function overview() {
    bodyEl.innerHTML = '<div class="af-skel af-skel-row"></div>';
    const ov = st.v42 ? await supabase.rpc('ai_admin_overview') : { data: null, error: { message: 'migration' } };
    const o = ov.data || {};
    const provRows = st.providers.map((p) => ({ p, h: health(p.id), av: avail(p.id) }));
    bodyEl.innerHTML = String(html`
      <div class="ai5-kpis">
        <div class="ai5-kpi"><small>${x('ov.providers')}</small><b>${provRows.filter((r) => r.p.enabled && r.av).length} / ${provRows.length}</b><span>${x('ov.providersHint')}</span></div>
        <div class="ai5-kpi"><small>${x('ov.models')}</small><b>${o.models_enabled ?? '—'}</b><span>${x('ov.modelsHint', { n: o.models_listed ?? 0 })}</span></div>
        <div class="ai5-kpi"><small>${x('ov.freePaid')}</small><b>${o.models_free ?? 0} / ${o.models_paid ?? 0}</b><span>${x('ov.freePaidHint')}</span></div>
        <div class="ai5-kpi"><small>${x('ov.specialists')}</small><b>${o.specialists_enabled ?? '—'} / 8</b><span>${x('ov.tasks', { r: o.tasks?.running ?? 0, d: o.tasks?.done ?? 0, e: o.tasks?.error ?? 0 })}</span></div>
        <div class="ai5-kpi"><small>${x('ov.today')}</small><b>${o.today?.requests ?? 0}</b><span>${x('ov.todayHint', { p: o.today?.platform ?? 0, b: o.today?.byok ?? 0, l: o.today?.local ?? 0, e: o.today?.errors ?? 0 })}</span></div>
        <div class="ai5-kpi"><small>${x('ov.cost')}</small><b>${money(o.month?.cost ?? 0)}</b><span>${o.month?.unknown_cost ? x('ov.costUnknown', { n: o.month.unknown_cost }) : x('ov.costHint')}</span></div>
      </div>
      ${section(x('ov.status'), x('ov.statusSub'), html`<div class="af-table-wrap"><table class="af-table"><thead><tr><th>${x('p.provider')}</th><th>${x('p.state')}</th><th>${x('p.key')}</th><th>${x('p.lastOk')}</th><th>${x('p.lastErr')}</th></tr></thead><tbody>
        ${provRows.map(({ p, h, av }) => html`<tr><td><b>${pName(p.id)}</b></td><td>${ok(p.enabled && av)} ${p.enabled ? x('p.on') : x('p.off')}</td><td>${p.key_env ? (av ? x('p.keySet') : x('p.keyMissing', { k: p.key_env })) : x('p.noKeyNeeded')}</td>
          <td>${h?.last_ok_at ? fmtRelative(h.last_ok_at) : '—'}</td><td>${h?.last_error ? html`<small>${fmtRelative(h.last_error_at)} · ${h.last_error}</small>` : '—'}</td></tr>`)}</tbody></table></div>`)}
      ${section(x('ov.errors'), '', (o.errors || []).length ? html`<ul class="ai5-list">${o.errors.map((e) => html`<li><small>${fmtDateTime(e.created_at)}</small> ${pName(e.provider)} · ${e.model || '—'} · <b>${e.error_code || 'error'}</b>${e.specialist ? ' · ' + e.specialist : ''}</li>`)}</ul>` : html`<p class="af-muted">${x('ov.noErrors')}</p>`)}`);
  }

  // =================================================================== PROVIDERS
  function providers() {
    bodyEl.innerHTML = String(html`${st.status?.error ? html`<p class="ai4-warn">${x('statusError')} [${st.status.error}]</p>` : ''}
      <div class="ai5-grid">${st.providers.map((p) => { const h = health(p.id); const av = avail(p.id); const n = st.models.filter((m) => m.provider === p.id); return html`
      <form class="af-card ai5-prov" data-p="${p.id}">
        <header><b>${pName(p.id)}</b>${ok(p.enabled && av)}<small>${p.kind}${p.paid ? ' · ' + x('p.paid') : ''}</small></header>
        <p class="ai4-small">${p.note || ''}</p>
        <dl class="ai5-dl"><dt>${x('p.key')}</dt><dd>${p.key_env ? (av ? x('p.keySet') : x('p.keyMissing', { k: p.key_env })) : x('p.noKeyNeeded')}</dd>
          <dt>${x('p.models')}</dt><dd>${x('p.modelsN', { e: n.filter((m) => m.enabled).length, l: n.length })}</dd>
          <dt>${x('p.lastOk')}</dt><dd>${h?.last_ok_at ? fmtDateTime(h.last_ok_at) : '—'}</dd>
          <dt>${x('p.lastErr')}</dt><dd>${h?.last_error ? html`${fmtDateTime(h.last_error_at)}<br/><small>${h.last_error}</small>` : '—'}</dd>
          ${h?.cooldown_until && Date.parse(h.cooldown_until) > Date.now() ? html`<dt>${x('p.cooldown')}</dt><dd>${fmtDateTime(h.cooldown_until)}</dd>` : ''}</dl>
        <label class="af-switch"><span>${x('p.enabled')}<small>${x('p.enabledHint')}</small></span><input type="checkbox" name="enabled" ${p.enabled ? 'checked' : ''} /></label>
        <label class="af-switch"><span>${x('p.byok')}<small>${x('p.byokHint')}</small></span><input type="checkbox" name="allow_byok" ${p.allow_byok ? 'checked' : ''} /></label>
        <label class="af-switch"><span>${x('p.paidFlag')}<small>${x('p.paidHint')}</small></span><input type="checkbox" name="paid" ${p.paid ? 'checked' : ''} /></label>
        <div class="af-row"><label class="af-field"><span>${x('p.priority')}</span><input type="number" name="priority" min="0" max="1000" value="${p.priority}" /></label>
          <label class="af-field"><span>${x('p.budget')}</span><input type="number" name="monthly_budget_usd" min="0" step="0.01" value="${p.monthly_budget_usd ?? 0}" /></label></div>
        <div class="af-row">${saveBtn()}<button type="button" class="af-btn" data-discover ${av ? '' : 'disabled'}>${x('p.test')}</button></div>
        <p class="ai4a-out" data-out></p>
      </form>`; })}</div>`);
    $$('[data-p]', bodyEl).forEach((f) => {
      const id = f.dataset.p;
      f.addEventListener('submit', async (e) => {
        e.preventDefault(); const b = $('button[type=submit]', f);
        const pr = Number(f.priority.value); const bud = Number(f.monthly_budget_usd.value);
        if (!(pr >= 0 && pr <= 1000) || !(bud >= 0)) { toast(x('invalid'), 'err'); return; }
        if (f.paid.checked && f.enabled.checked && !(bud > 0)) toast(x('p.paidNoBudget'), 'info', 8000);
        const patch = { enabled: f.enabled.checked, allow_byok: f.allow_byok.checked, paid: f.paid.checked, priority: pr, monthly_budget_usd: bud };
        if (await save(b, () => supabase.from('ai_providers').update(patch).eq('id', id))) Object.assign(st.providers.find((p) => p.id === id), patch);
      });
      $('[data-discover]', f).addEventListener('click', async (e) => {
        const b = e.currentTarget; setBusy(b, true); const out = $('[data-out]', f);
        try {
          const r = await callFunction('ai-chat', { action: 'catalog_refresh', provider: id });
          const rep = (r.report || [])[0];
          out.textContent = rep ? (rep.ok ? x('p.discovered', { n: rep.listed, a: rep.added, m: rep.missing }) : `${x('p.testFailed')} [${rep.code}${rep.detail ? ': ' + rep.detail : ''}]`) : x('p.noKeyShort');
          await load(); setTimeout(() => go('providers'), 1200);
        } catch (er) { out.textContent = `${x('p.testFailed')} [${er.code || ''} ${er.detail || ''}]`; }
        setBusy(b, false);
      });
    });
  }

  // =================================================================== MODEL CATALOG
  let mf = { q: '', provider: '', cap: '', cost: '', state: '' }; let page = 0;
  function models() {
    const provs = [...new Set(st.models.map((m) => m.provider))];
    bodyEl.innerHTML = String(html`<div class="ai5-toolbar">
      <input type="search" class="wx-input" data-mq placeholder="${x('m.search')}" value="${mf.q}" />
      <select class="ws-select" data-mp><option value="">${x('m.allProviders')}</option>${provs.map((p) => html`<option value="${p}" ${mf.provider === p ? 'selected' : ''}>${pName(p)}</option>`)}</select>
      <select class="ws-select" data-mc><option value="">${x('m.anyCap')}</option>${['vision', 'tools', 'reasoning', 'image_gen', 'files'].map((c) => html`<option value="${c}" ${mf.cap === c ? 'selected' : ''}>${x('cap.' + c)}</option>`)}</select>
      <select class="ws-select" data-mo><option value="">${x('m.anyCost')}</option>${['free', 'free_tier', 'paid', 'unknown'].map((c) => html`<option value="${c}" ${mf.cost === c ? 'selected' : ''}>${x('cost.' + c)}</option>`)}</select>
      <select class="ws-select" data-ms><option value="">${x('m.anyState')}</option><option value="on" ${mf.state === 'on' ? 'selected' : ''}>${x('m.enabledOnly')}</option><option value="off" ${mf.state === 'off' ? 'selected' : ''}>${x('m.disabledOnly')}</option><option value="missing" ${mf.state === 'missing' ? 'selected' : ''}>${x('m.missing')}</option></select>
      <button type="button" class="af-btn" data-refresh-all>${x('m.refreshAll')}</button></div>
      <p class="af-muted ai4-small">${x('m.sub')}</p><div data-mlist></div>`);
    const list = () => {
      const q = mf.q.trim().toLowerCase();
      const rows = st.models.filter((m) => (!q || `${m.model_id} ${m.display_name} ${m.description}`.toLowerCase().includes(q)) && (!mf.provider || m.provider === mf.provider) && (!mf.cap || m[mf.cap]) && (!mf.cost || m.cost_class === mf.cost)
        && (!mf.state || (mf.state === 'on' ? m.enabled : mf.state === 'off' ? !m.enabled : m.status === 'missing')));
      const pageRows = rows.slice(page * 60, page * 60 + 60);
      $('[data-mlist]', bodyEl).innerHTML = String(html`<p class="ai4-small">${x('m.count', { n: rows.length, e: rows.filter((m) => m.enabled).length })}</p>
        <div class="af-table-wrap"><table class="af-table ai5-models"><thead><tr><th>${x('m.on')}</th><th>${x('m.model')}</th><th>${x('m.caps')}</th><th>${x('m.ctx')}</th><th>${x('m.price')}</th><th>${x('m.status')}</th><th></th></tr></thead><tbody>
        ${pageRows.map((m) => html`<tr data-m="${m.provider}|${m.model_id}" class="${m.status === 'missing' ? 'is-off' : ''}">
          <td><input type="checkbox" data-on ${m.enabled ? 'checked' : ''} aria-label="${x('m.on')}" /> <button type="button" class="ai5-star ${m.recommended ? 'is-on' : ''}" data-rec title="${x('m.recommended')}">★</button></td>
          <td><b>${m.display_name || m.model_id}</b><br/><small>${pName(m.provider)} · ${m.model_id}</small></td>
          <td>${['vision', 'tools', 'reasoning', 'image_gen', 'files'].filter((c) => m[c]).map((c) => html`<em class="mp-cap">${x('cap.' + c)}</em>`)}${m.meta?.inferred ? html`<em class="mp-cap is-muted" title="${x('m.inferredHint')}">${x('m.inferred')}</em>` : ''}</td>
          <td>${m.context_length ? Math.round(m.context_length / 1000) + 'K' : '—'}${m.max_output ? html`<br/><small>out ${Math.round(m.max_output / 1000)}K</small>` : ''}</td>
          <td><em class="mp-cost mp-cost--${m.cost_class}">${x('cost.' + m.cost_class)}</em><br/><small>${m.price_in != null || m.price_out != null ? `$${m.price_in ?? '?'} / $${m.price_out ?? '?'} ·1M` : m.price_image != null ? `$${m.price_image}/img` : ''}</small></td>
          <td>${m.status === 'ok' ? html`${ok(true)} ${x('m.tested')}` : m.status === 'error' ? html`${ok(false)} <small>${m.last_error || ''}</small>` : m.status === 'missing' ? x('m.missing') : x('m.listed')}${m.tested_at ? html`<br/><small>${fmtRelative(m.tested_at)}</small>` : ''}</td>
          <td><button type="button" class="af-link" data-edit>${x('m.details')}</button> <button type="button" class="af-link" data-test>${x('m.test')}</button></td></tr>`)}
        </tbody></table></div>
        ${rows.length > 60 ? html`<div class="af-row"><button type="button" class="af-btn" data-prev ${page ? '' : 'disabled'}>←</button><span>${page + 1} / ${Math.ceil(rows.length / 60)}</span><button type="button" class="af-btn" data-next ${(page + 1) * 60 < rows.length ? '' : 'disabled'}>→</button></div>` : ''}`);
      $('[data-prev]', bodyEl)?.addEventListener('click', () => { page--; list(); });
      $('[data-next]', bodyEl)?.addEventListener('click', () => { page++; list(); });
      $$('[data-m]', bodyEl).forEach((tr) => {
        const [prov, ...rest] = tr.dataset.m.split('|'); const id = rest.join('|'); const m = st.models.find((r) => r.provider === prov && r.model_id === id);
        $('[data-on]', tr).addEventListener('change', async (e) => {
          const on = e.target.checked;
          if (on && (m.cost_class === 'paid') && !(st.providers.find((p) => p.id === prov)?.monthly_budget_usd > 0)) toast(x('m.paidWarn'), 'info', 8000);
          const { error: er } = await supabase.from('ai_models').update({ enabled: on }).eq('provider', prov).eq('model_id', id);
          if (er) { e.target.checked = !on; toast(x('saveFailed') + ': ' + er.message, 'err'); } else { m.enabled = on; toast(on ? x('m.enabledOk') : x('m.disabledOk'), 'ok', 1500); }
        });
        $('[data-rec]', tr).addEventListener('click', async (e) => {
          const v = !m.recommended; const { error: er } = await supabase.from('ai_models').update({ recommended: v }).eq('provider', prov).eq('model_id', id);
          if (er) toast(er.message, 'err'); else { m.recommended = v; e.currentTarget.classList.toggle('is-on', v); }
        });
        $('[data-test]', tr).addEventListener('click', (e) => testModel(e.currentTarget, m));
        $('[data-edit]', tr).addEventListener('click', () => editModel(m));
      });
    };
    const bind = (sel, key) => $(sel, bodyEl).addEventListener(sel === '[data-mq]' ? 'input' : 'change', (e) => { mf[key] = e.target.value; page = 0; list(); });
    bind('[data-mq]', 'q'); bind('[data-mp]', 'provider'); bind('[data-mc]', 'cap'); bind('[data-mo]', 'cost'); bind('[data-ms]', 'state');
    $('[data-refresh-all]', bodyEl).addEventListener('click', async (e) => {
      const b = e.currentTarget; setBusy(b, true);
      try { const r = await callFunction('ai-chat', { action: 'catalog_refresh' }); toast((r.report || []).map((p) => `${pName(p.provider)}: ${p.ok ? p.listed : p.code}`).join(' · ') || x('p.noKeyShort'), 'info', 9000); await load(); models(); }
      catch (er) { toast(x('p.testFailed') + ' ' + (er.code || ''), 'err'); }
      setBusy(b, false);
    });
    list();
  }
  async function testModel(btn, m) {
    setBusy(btn, true);
    try {
      const r = await callFunction('ai-chat', { action: 'model_test', provider: m.provider, model: m.model_id });
      m.status = 'ok'; m.tested_at = new Date().toISOString();
      if (r.image) modal({ title: m.display_name, body: Object.assign(document.createElement('div'), { innerHTML: `<img src="${r.image}" alt="" style="max-width:100%" /><p class="ai4-small">${r.latency_ms} ms</p>` }), size: 'md' });
      else toast(`${x('m.testOk')} · ${r.latency_ms} ms · «${(r.reply || '').slice(0, 40)}»`, 'ok', 6000);
    } catch (e) { m.status = 'error'; m.last_error = e.code; toast(`${x('m.testFail')} [${e.code}${e.detail ? ': ' + e.detail : ''}]`, 'err', 10000); }
    setBusy(btn, false);
  }
  async function editModel(m) {
    const f = document.createElement('form'); f.className = 'ai5-edit';
    f.innerHTML = String(html`<p class="ai4-small">${m.description || x('m.noDesc')}</p>
      <dl class="ai5-dl"><dt>ID</dt><dd>${m.model_id}</dd><dt>${x('m.inputs')}</dt><dd>${(m.input_modalities || []).join(', ')}</dd><dt>${x('m.outputs')}</dt><dd>${(m.output_modalities || []).join(', ')}</dd>
        <dt>${x('m.reasoningParams')}</dt><dd>${(m.reasoning_params || []).join(', ') || '—'}</dd><dt>${x('m.limitations')}</dt><dd>${m.limitations || '—'}</dd><dt>${x('m.listedAt')}</dt><dd>${fmtDateTime(m.listed_at)}</dd></dl>
      <fieldset class="ai5-fs"><legend>${x('m.tiers')}</legend>${TIERS.map((ti) => html`<label class="af-check"><input type="checkbox" name="tier" value="${ti}" ${(m.tiers || []).includes(ti) ? 'checked' : ''} /> ${x('tier.' + ti)}</label>`)}</fieldset>
      <div class="af-row"><label class="af-field"><span>${x('m.priceIn')}</span><input type="number" step="0.0001" min="0" name="price_in" value="${m.price_in ?? ''}" ${m.provider === 'openrouter' ? 'readonly' : ''} /></label>
        <label class="af-field"><span>${x('m.priceOut')}</span><input type="number" step="0.0001" min="0" name="price_out" value="${m.price_out ?? ''}" ${m.provider === 'openrouter' ? 'readonly' : ''} /></label></div>
      <label class="af-field"><span>${x('m.costClass')}</span><select class="ws-select" name="cost_class">${['free', 'free_tier', 'paid', 'unknown'].map((c) => html`<option value="${c}" ${m.cost_class === c ? 'selected' : ''}>${x('cost.' + c)}</option>`)}</select></label>
      <fieldset class="ai5-fs"><legend>${x('m.capsEdit')}</legend>${['vision', 'tools', 'reasoning', 'image_gen', 'files'].map((c) => html`<label class="af-check"><input type="checkbox" name="cap_${c}" ${m[c] ? 'checked' : ''} ${m.meta?.inferred ? '' : 'disabled'} /> ${x('cap.' + c)}</label>`)}
        <p class="ai4-small">${m.meta?.inferred ? x('m.capsInferred') : x('m.capsConfirmed')}</p></fieldset>
      <p class="ai4-small">${m.provider === 'openrouter' ? x('m.pricesFromApi') : x('m.pricesManual')}</p>`);
    const okd = await modal({ title: m.display_name || m.model_id, body: f, size: 'md', actions: [{ label: t('common.cancel'), value: false }, { label: a('save'), primary: true, value: true }] });
    if (!okd) return;
    const tiers = $$('input[name=tier]:checked', f).map((i) => i.value);
    if (!tiers.length) { toast(x('m.needTier'), 'err'); return; }
    const pi = num(f.price_in.value); const po = num(f.price_out.value);
    if ((pi != null && pi < 0) || (po != null && po < 0)) { toast(x('invalid'), 'err'); return; }
    const patch = { tiers, cost_class: f.cost_class.value, ...(m.provider === 'openrouter' ? {} : { price_in: pi, price_out: po }) };
    if (m.meta?.inferred) ['vision', 'tools', 'reasoning', 'image_gen', 'files'].forEach((c) => { patch[c] = f['cap_' + c].checked; });
    if (patch.cost_class === 'paid' && pi == null && po == null && m.provider !== 'openrouter') toast(x('m.paidNoPrice'), 'info', 8000);
    const { error: er } = await supabase.from('ai_models').update(patch).eq('provider', m.provider).eq('model_id', m.model_id);
    if (er) toast(x('saveFailed') + ': ' + er.message, 'err'); else { Object.assign(m, patch); toast(a('saved'), 'ok'); models(); }
  }

  // =================================================================== SPECIALISTS
  function eligible(spId) {
    const need = SPEC_NEEDS[spId] || {};
    return st.models.filter((m) => m.enabled && m.status !== 'missing' && (need.image_gen ? m.image_gen : !m.image_gen) && (!need.tools || m.tools));
  }
  function specialists() {
    bodyEl.innerHTML = String(html`<p class="af-muted ai4-small">${x('s.sub')}</p><div class="ai5-grid">${st.specialists.map((sp) => {
      const el2 = eligible(sp.id); const opt = (p, m) => el2.map((r) => html`<option value="${r.provider}|${r.model_id}" ${r.provider === p && r.model_id === m ? 'selected' : ''}>${pName(r.provider)} · ${r.display_name || r.model_id}${r.cost_class === 'paid' ? ' · $' : ''}</option>`);
      const missing = sp.model && !el2.find((r) => r.provider === sp.provider && r.model_id === sp.model);
      return html`<form class="af-card ai5-spec" data-s="${sp.id}">
        <header><b>${t('ax5.sp.' + sp.id)}</b><small>${t('ax5.spHint.' + sp.id)}</small></header>
        <p class="ai4-small">${x('s.tools')}: ${x('s.toolsOf.' + sp.id)} · ${x('s.formats')}: ${x('s.formatsOf.' + sp.id)}</p>
        <label class="af-switch"><span>${x('s.enabled')}</span><input type="checkbox" name="enabled" ${sp.enabled !== false ? 'checked' : ''} ${sp.id === 'general' ? 'disabled' : ''} /></label>
        <label class="af-field"><span>${x('s.model')}<small>${x('s.modelHint')}</small></span><select class="ws-select" name="model"><option value="">${x('s.auto')}</option>${opt(sp.provider, sp.model)}</select></label>
        ${missing ? html`<p class="ai4-warn">${x('s.modelMissing', { m: sp.model })}</p>` : ''}
        ${sp.id === 'image' && !el2.length ? html`<p class="ai4-warn">${x('s.noImageModels')}</p>` : ''}
        <label class="af-field"><span>${x('s.backup')}</span><select class="ws-select" name="backup"><option value="">${x('s.none')}</option>${opt(sp.backup_provider, sp.backup_model)}</select></label>
        <div class="af-row"><label class="af-field"><span>${x('s.reasoning')}</span><select class="ws-select" name="reasoning">${LEVELS.map((l) => html`<option value="${l}" ${sp.reasoning === l ? 'selected' : ''}>${t('ax5.lvl.' + l)}</option>`)}</select></label>
          <label class="af-field"><span>${x('s.web')}</span><select class="ws-select" name="web">${['user', 'always', 'never'].map((w) => html`<option value="${w}" ${sp.web === w ? 'selected' : ''}>${x('s.web_' + w)}</option>`)}</select></label></div>
        <label class="af-field"><span>${x('s.instructions')}<small>${x('s.instructionsHint')}</small></span><textarea name="instructions" rows="3" maxlength="4000">${sp.instructions || ''}</textarea></label>
        <div class="af-row">${saveBtn()}<button type="button" class="af-btn" data-test-spec>${x('s.test')}</button></div><p class="ai4a-out" data-out></p></form>`; })}</div>`);
    $$('[data-s]', bodyEl).forEach((f) => {
      const id = f.dataset.s; const sp = st.specialists.find((r) => r.id === id);
      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        const [mp, ...mm] = (f.model.value || '').split('|'); const [bp, ...bm] = (f.backup.value || '').split('|');
        if (f.model.value && f.model.value === f.backup.value) { toast(x('s.sameBackup'), 'err'); return; }
        const patch = { enabled: id === 'general' ? true : f.enabled.checked, provider: f.model.value ? mp : null, model: f.model.value ? mm.join('|') : null, backup_provider: f.backup.value ? bp : null, backup_model: f.backup.value ? bm.join('|') : null,
          reasoning: f.reasoning.value, web: f.web.value, instructions: f.instructions.value.slice(0, 4000) };
        if (await save($('button[type=submit]', f), () => supabase.from('ai_specialists').update(patch).eq('id', id))) Object.assign(sp, patch);
      });
      $('[data-test-spec]', f).addEventListener('click', async (e) => {
        const out = $('[data-out]', f); const [mp, ...mm] = (f.model.value || '').split('|');
        if (!f.model.value) { out.textContent = x('s.testAuto'); return; }
        const m = st.models.find((r) => r.provider === mp && r.model_id === mm.join('|'));
        const b = e.currentTarget; setBusy(b, true);
        try {
          const r = await callFunction('ai-chat', { action: 'model_test', provider: mp, model: mm.join('|'), query: id === 'image' ? 'a minimal flat icon of a house, white background' : id === 'website' || id === 'coding' ? 'Return only a JavaScript function that adds two numbers.' : 'Reply with the single word OK.' });
          out.textContent = `${x('m.testOk')} · ${r.latency_ms} ms${m?.image_gen ? ' · ' + x('s.imageReturned') : r.reply ? ' · «' + r.reply.slice(0, 60) + '»' : ''}`;
        } catch (er) { out.textContent = `${x('m.testFail')} [${er.code}${er.detail ? ': ' + er.detail : ''}]`; }
        setBusy(b, false);
      });
    });
  }

  // =================================================================== ROUTING (+ general switches, web search)
  function routing() {
    const r = st.routing || { rules: {}, allow_fallback: true, simple_max_chars: 280, complex_min_chars: 1800 };
    const keyOf = (id) => st.status?.search?.find((e) => e.id === id);
    const enabledModels = st.models.filter((m) => m.enabled && !m.image_gen);
    bodyEl.innerHTML = String(html`<div class="ai5-grid ai5-grid--2">
      ${section(x('r.general'), x('r.generalSub'), html`<form data-gen>
        <label class="af-switch"><span>${a('aiEnabled')}<small>${x('r.enabledHint')}</small></span><input type="checkbox" name="enabled" ${st.s.enabled ? 'checked' : ''} /></label>
        <label class="af-switch"><span>${a('aiWeb')}<small>${x('r.webHint')}</small></span><input type="checkbox" name="web_search" ${st.s.web_search !== false ? 'checked' : ''} /></label>
        <label class="af-field"><span>${a('aiMaxChars')}<small>${x('r.maxCharsHint')}</small></span><input type="number" min="200" max="20000" name="max_input_chars" value="${st.s.max_input_chars}" /></label>
        <label class="af-field"><span>${a('aiExtra')}<small>${x('r.extraHint')}</small></span><textarea name="extra_instructions" rows="4" maxlength="4000">${st.s.extra_instructions || ''}</textarea></label>
        ${saveBtn()}</form>`)}
      ${section(x('r.routing'), x('r.routingSub'), html`<form data-rt>
        <label class="af-field"><span>${x('r.defaultModel')}<small>${x('r.defaultModelHint')}</small></span><select class="ws-select" name="default_model"><option value="">${x('s.auto')}</option>${enabledModels.map((m) => html`<option value="${m.provider}|${m.model_id}" ${r.default_provider === m.provider && r.default_model === m.model_id ? 'selected' : ''}>${pName(m.provider)} · ${m.display_name || m.model_id}</option>`)}</select></label>
        <label class="af-field"><span>${x('r.reasoning')}<small>${x('r.reasoningHint')}</small></span><select class="ws-select" name="default_reasoning">${LEVELS.map((l) => html`<option value="${l}" ${(r.default_reasoning || 'normal') === l ? 'selected' : ''}>${t('ax5.lvl.' + l)}</option>`)}</select></label>
        ${TIERS.map((ti) => html`<label class="af-field"><span>${x('r.order', { tier: x('tier.' + ti) })}<small>${x('r.orderHint')}</small></span><input name="rule_${ti}" value="${(r.rules?.[ti] || []).join(', ')}" pattern="[a-z0-9_, ]*" /></label>`)}
        <label class="af-switch"><span>${x('r.fallback')}<small>${x('r.fallbackHint')}</small></span><input type="checkbox" name="allow_fallback" ${r.allow_fallback ? 'checked' : ''} /></label>
        <div class="af-row"><label class="af-field"><span>${x('r.simpleMax')}</span><input type="number" min="20" max="5000" name="simple_max_chars" value="${r.simple_max_chars}" /></label>
          <label class="af-field"><span>${x('r.complexMin')}</span><input type="number" min="200" max="50000" name="complex_min_chars" value="${r.complex_min_chars}" /></label></div>
        <p class="ai4-small">${x('r.costProtection')}</p>${saveBtn()}</form>`)}
      ${section(x('r.search'), x('r.searchSub'), html`<form data-search>
        <label class="af-switch"><span>${x('r.searchPaid')}<small>${x('r.searchPaidHint')}</small></span><input type="checkbox" name="search_allow_paid" ${r.search_allow_paid ? 'checked' : ''} /></label>
        <div class="af-row"><label class="af-field"><span>${x('r.results')}</span><input type="number" min="2" max="10" name="search_results" value="${r.search_results ?? 6}" /></label>
          <label class="af-field"><span>${x('r.pages')}<small>${x('r.pagesHint')}</small></span><input type="number" min="0" max="5" name="search_fetch_pages" value="${r.search_fetch_pages ?? 3}" /></label></div>
        ${saveBtn()}</form>
        <div class="af-table-wrap"><table class="af-table"><thead><tr><th>${x('r.engine')}</th><th>${x('r.cost')}</th><th>${x('r.key')}</th><th>${x('r.on')}</th><th>${x('p.priority')}</th><th>${x('r.health')}</th><th></th></tr></thead><tbody>
        ${st.engines.map((e) => { const k = keyOf(e.id); return html`<tr data-e="${e.id}"><td><b>${e.label}</b><br/><small>${e.note}</small></td><td><em class="mp-cost mp-cost--${e.cost_class}">${x('cost.' + e.cost_class)}</em></td>
          <td>${e.id === 'gemini_native' ? x('r.viaGemini') : k ? (k.key_set ? x('p.keySet') : x('p.keyMissing', { k: e.id === 'searxng' ? 'SEARXNG_URL' : e.id === 'google_cse' ? 'GOOGLE_CSE_KEY + GOOGLE_CSE_CX' : e.key_env })) : '—'}</td>
          <td><input type="checkbox" data-eon ${e.enabled ? 'checked' : ''} /></td><td><input type="number" class="ai5-num" data-epr min="0" max="1000" value="${e.priority}" /></td>
          <td>${e.last_ok_at ? html`${ok(true)} ${fmtRelative(e.last_ok_at)}` : '—'}${e.last_error ? html`<br/><small>${fmtRelative(e.last_error_at)} · ${e.last_error}</small>` : ''}</td>
          <td>${['gemini_native', 'openrouter_web'].includes(e.id) ? '' : html`<button type="button" class="af-link" data-etest>${x('m.test')}</button>`}</td></tr>`; })}
        </tbody></table></div>`)}
      </div>`);
    $('[data-gen]', bodyEl).addEventListener('submit', async (e) => {
      e.preventDefault(); const f = e.target; const mc = Number(f.max_input_chars.value);
      if (!(mc >= 200 && mc <= 20000)) { toast(x('invalid'), 'err'); return; }
      const patch = { enabled: f.enabled.checked, max_input_chars: mc, extra_instructions: f.extra_instructions.value.slice(0, 4000) };
      if ('web_search' in st.s) patch.web_search = f.web_search.checked;
      if (await save($('button[type=submit]', f), () => supabase.from('ai_settings').update(patch).eq('id', 1))) Object.assign(st.s, patch);
    });
    $('[data-rt]', bodyEl).addEventListener('submit', async (e) => {
      e.preventDefault(); const f = e.target;
      const known = new Set(st.providers.map((p) => p.id).concat('local'));
      const rules = {}; for (const ti of TIERS) { rules[ti] = f['rule_' + ti].value.split(',').map((v) => v.trim()).filter(Boolean); const bad = rules[ti].find((v) => !known.has(v)); if (bad) { toast(x('r.unknownProvider', { p: bad }), 'err'); return; } }
      const sm = Number(f.simple_max_chars.value); const cm = Number(f.complex_min_chars.value);
      if (!(sm >= 20 && cm > sm)) { toast(x('r.badThresholds'), 'err'); return; }
      const [dp, ...dm] = (f.default_model.value || '').split('|');
      const patch = { rules, allow_fallback: f.allow_fallback.checked, simple_max_chars: sm, complex_min_chars: cm, default_reasoning: f.default_reasoning.value, default_provider: f.default_model.value ? dp : null, default_model: f.default_model.value ? dm.join('|') : null };
      if (await save($('button[type=submit]', f), () => supabase.from('ai_routing').update(patch).eq('id', 1))) st.routing = { ...st.routing, ...patch };
    });
    $('[data-search]', bodyEl).addEventListener('submit', async (e) => {
      e.preventDefault(); const f = e.target; const n = Number(f.search_results.value); const pg = Number(f.search_fetch_pages.value);
      if (!(n >= 2 && n <= 10 && pg >= 0 && pg <= 5)) { toast(x('invalid'), 'err'); return; }
      if (f.search_allow_paid.checked && !st.routing?.search_allow_paid && !(await confirmDialog(x('r.searchPaid'), x('r.paidConfirm')))) return;
      const patch = { search_allow_paid: f.search_allow_paid.checked, search_results: n, search_fetch_pages: pg };
      if (await save($('button[type=submit]', f), () => supabase.from('ai_routing').update(patch).eq('id', 1))) st.routing = { ...st.routing, ...patch };
    });
    $$('[data-e]', bodyEl).forEach((tr) => {
      const id = tr.dataset.e; const eng = st.engines.find((r) => r.id === id);
      const upd = async (patch) => { const { error: er } = await supabase.from('ai_search_engines').update(patch).eq('id', id); if (er) { toast(x('saveFailed') + ': ' + er.message, 'err'); return false; } Object.assign(eng, patch); toast(a('saved'), 'ok', 1400); return true; };
      $('[data-eon]', tr).addEventListener('change', async (e) => {
        if (e.target.checked && eng.paid && !st.routing?.search_allow_paid) toast(x('r.paidEngineOff'), 'info', 8000);
        if (!(await upd({ enabled: e.target.checked }))) e.target.checked = !e.target.checked;
      });
      $('[data-epr]', tr).addEventListener('change', (e) => { const v = Number(e.target.value); if (v >= 0 && v <= 1000) upd({ priority: v }); else toast(x('invalid'), 'err'); });
      $('[data-etest]', tr)?.addEventListener('click', async (e) => {
        const b = e.currentTarget; setBusy(b, true);
        try { const r = await callFunction('ai-chat', { action: 'search_test', engine: id, query: 'Supabase Edge Functions' }); toast(`${eng.label}: ${r.hits.length} · ${r.latency_ms} ms · ${r.hits[0]?.title || ''}`, 'ok', 7000); }
        catch (er) { toast(`${eng.label}: ${x('m.testFail')} [${(er.details?.errors || []).map((z) => z.code).join(', ') || er.code}]`, 'err', 9000); }
        setBusy(b, false);
      });
    });
  }

  // =================================================================== USAGE & LIMITS
  async function usage() {
    bodyEl.innerHTML = '<div class="af-skel af-skel-row"></div>';
    const since = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
    const [ov, byModel, days] = await Promise.all([st.v42 ? supabase.rpc('ai_admin_overview') : { data: null }, supabase.rpc('ai_admin_usage', { p_days: 30 }), supabase.from('ai_usage').select('day,count').gte('day', since).limit(20000)]);
    const o = ov.data || {}; const rows = byModel.data || [];
    const byDay = {}; (days.data || []).forEach((r) => { byDay[r.day] = (byDay[r.day] || 0) + r.count; });
    const dayKeys = Array.from({ length: 30 }, (_, i) => new Date(Date.now() - (29 - i) * 864e5).toISOString().slice(0, 10)); const maxD = Math.max(1, ...dayKeys.map((d) => byDay[d] || 0));
    const sum = (src) => rows.filter((r) => r.source === src).reduce((n, r) => n + Number(r.requests), 0);
    bodyEl.innerHTML = String(html`
      <div class="ai5-kpis">
        <div class="ai5-kpi"><small>${x('u.today')}</small><b>${o.today?.requests ?? 0}</b><span>${x('u.todayUsers', { n: o.today?.users ?? 0 })}</span></div>
        <div class="ai5-kpi"><small>${x('u.month')}</small><b>${o.month?.requests ?? 0}</b><span>${x('u.monthErr', { n: o.month?.errors ?? 0 })}</span></div>
        <div class="ai5-kpi"><small>${x('u.platform')}</small><b>${sum('platform') + sum('hosted')}</b><span>${x('u.platformHint')}</span></div>
        <div class="ai5-kpi"><small>${x('u.own')}</small><b>${sum('byok')} / ${sum('local')}</b><span>${x('u.ownHint')}</span></div>
        <div class="ai5-kpi"><small>${x('u.cost')}</small><b>${money(o.month?.cost ?? 0)}</b><span>${x('ov.costHint')}</span></div>
      </div>
      ${section(x('u.daily'), x('u.dailySub'), html`<div class="ai5-bars" role="img" aria-label="${x('u.daily')}">${dayKeys.map((d) => html`<span title="${d}: ${byDay[d] || 0}"><i style="--h:${Math.round(((byDay[d] || 0) / maxD) * 100)}%"></i></span>`)}</div>`)}
      <div class="ai5-grid ai5-grid--2">
      ${section(x('u.byModel'), '', rows.length ? html`<div class="af-table-wrap"><table class="af-table"><thead><tr><th>${x('m.model')}</th><th>${x('u.source')}</th><th>${x('u.req')}</th><th>${x('u.err')}</th><th>${x('u.tokens')}</th><th>${x('u.cost')}</th></tr></thead><tbody>
        ${rows.map((r) => html`<tr><td>${pName(r.provider)} · <small>${r.model}</small></td><td>${x('src.' + r.source)}</td><td>${r.requests}</td><td>${r.errors}</td><td><small>${r.tokens_in} / ${r.tokens_out}</small></td><td>${money(r.cost_usd)}</td></tr>`)}</tbody></table></div>` : html`<p class="af-muted">${x('u.none')}</p>`)}
      ${section(x('u.bySpecialist'), '', (o.by_specialist || []).length ? html`<ul class="ai5-list">${o.by_specialist.map((r) => html`<li><b>${t('ax5.sp.' + r.specialist) || r.specialist}</b> · ${r.requests} · ${x('u.err')}: ${r.errors}</li>`)}</ul>` : html`<p class="af-muted">${x('u.none')}</p>`)}
      </div>
      ${section(x('u.plans'), x('u.plansSub'), html`<div class="af-table-wrap"><table class="af-table ai5-plans"><thead><tr><th>${x('u.plan')}</th><th>${x('u.daily')}</th><th>${x('u.unlimited')}</th><th>${x('u.perMinute')}</th><th>${x('u.maxTier')}</th><th>${x('u.paid')}</th><th>${x('u.byok')}</th><th>${x('u.credits')}</th><th></th></tr></thead><tbody>
        ${st.plans.map((p) => html`<tr data-plan="${p.id}"><td><b>${p.label || p.id}</b></td><td><input type="number" class="ai5-num" min="0" max="100000" name="daily_requests" value="${p.daily_requests}" /></td>
          <td><input type="checkbox" name="unlimited" ${p.unlimited ? 'checked' : ''} /></td><td><input type="number" class="ai5-num" min="1" max="600" name="per_minute" value="${p.per_minute}" /></td>
          <td><select class="ws-select" name="max_tier">${TIERS.map((ti) => html`<option value="${ti}" ${p.max_tier === ti ? 'selected' : ''}>${x('tier.' + ti)}</option>`)}</select></td>
          <td><input type="checkbox" name="allow_paid" ${p.allow_paid ? 'checked' : ''} /></td><td><input type="checkbox" name="allow_byok" ${p.allow_byok ? 'checked' : ''} /></td>
          <td><input type="number" class="ai5-num" min="0" step="0.01" name="monthly_credits" value="${p.monthly_credits ?? 0}" /></td><td><button type="button" class="af-btn" data-plan-save>${a('save')}</button></td></tr>`)}</tbody></table></div>`)}
      ${section(x('u.userPlan'), x('u.userPlanSub'), html`<form data-uf class="af-row ai5-uf">
        <label class="af-field"><span>Email</span><input type="email" name="email" required /></label>
        <label class="af-field"><span>${x('u.plan')}</span><select class="ws-select" name="plan">${st.plans.map((p) => html`<option value="${p.id}">${p.label || p.id}</option>`)}</select></label>
        <label class="af-field"><span>${x('u.creditsDelta')}</span><input type="number" step="0.01" name="credits" value="0" /></label>
        <button type="submit" class="af-btn af-btn--primary">${a('save')}</button><p class="ai4a-out" data-uout></p></form>`)}`);
    $$('[data-plan]', bodyEl).forEach((tr) => $('[data-plan-save]', tr).addEventListener('click', async (e) => {
      const v = (n) => $(`[name=${n}]`, tr);
      const dr = Number(v('daily_requests').value); const pm = Number(v('per_minute').value);
      if (!(dr >= 0 && pm >= 1)) { toast(x('invalid'), 'err'); return; }
      const patch = { daily_requests: dr, per_minute: pm, max_tier: v('max_tier').value, allow_paid: v('allow_paid').checked, allow_byok: v('allow_byok').checked, monthly_credits: Number(v('monthly_credits').value) || 0 };
      if (st.v42) patch.unlimited = v('unlimited').checked;
      await save(e.currentTarget, () => supabase.from('ai_plans').update(patch).eq('id', tr.dataset.plan));
    }));
    $('[data-uf]', bodyEl).addEventListener('submit', async (e) => {
      e.preventDefault(); const f = e.target; const b = $('button[type=submit]', f); setBusy(b, true);
      const { data, error: er } = await supabase.rpc('ai_admin_set_plan', { p_email: f.email.value.trim(), p_plan: f.plan.value, p_credits_delta: Number(f.credits.value) || 0, p_team: null });
      setBusy(b, false);
      $('[data-uout]', bodyEl).textContent = er ? (/user_not_found/.test(er.message) ? t('ax4a.userNotFound') : er.message) : t('ax4a.userPlanDone', { plan: data.plan, credits: Number(data.credits).toFixed(2) });
    });
  }

  // =================================================================== SECURITY
  async function security() {
    bodyEl.innerHTML = '<div class="af-skel af-skel-row"></div>';
    const { data: sec, error: er } = st.v42 ? await supabase.rpc('ai_admin_security') : { data: null, error: { message: 'migration' } };
    const S = sec || {};
    const row = (good, label, hint) => html`<li class="${good ? 'is-ok' : 'is-bad'}">${ok(good)}<span><b>${label}</b>${hint ? html`<small>${hint}</small>` : ''}</span></li>`;
    const secrets = [...st.providers.filter((p) => p.key_env).map((p) => ({ k: p.key_env, set: avail(p.id), what: pName(p.id) })),
      ...(st.status?.search || []).filter((e) => e.key_env || e.id === 'searxng').map((e) => ({ k: e.id === 'searxng' ? 'SEARXNG_URL' : e.id === 'google_cse' ? 'GOOGLE_CSE_KEY + GOOGLE_CSE_CX' : e.key_env, set: e.key_set, what: e.id }))];
    const uniq = secrets.filter((v, i) => secrets.findIndex((y) => y.k === v.k) === i);
    bodyEl.innerHTML = String(html`<div class="ai5-grid ai5-grid--2">
      ${section(x('sec.checks'), x('sec.checksSub'), er ? html`<p class="ai4-warn">${x('needMigration')}</p>` : html`<ul class="ai5-checks">
        ${row(S.keys_hidden && S.keys_no_policy, x('sec.keys'), x('sec.keysHint'))}
        ${row(st.status?.byok_secret, x('sec.byokSecret'), st.status?.byok_secret ? x('sec.byokSecretOk') : x('sec.byokSecretMissing'))}
        ${row(S.anon_blocked, x('sec.anon'), '')}
        ${row(S.ledger_read_only && S.usage_read_only, x('sec.ledger'), x('sec.ledgerHint'))}
        ${row(S.tasks_read_only, x('sec.tasks'), x('sec.tasksHint'))}
        ${row(S.rls_all, x('sec.rls'), '')}
        ${row(!(S.paid_providers || []).length, x('sec.paidProviders'), (S.paid_providers || []).length ? x('sec.paidList', { l: S.paid_providers.join(', ') }) : x('sec.noPaid'))}
        ${row(!(S.paid_search || []).length || !S.paid_search_allowed, x('sec.paidSearch'), S.paid_search_allowed ? x('sec.paidSearchOn') : x('sec.paidSearchOff'))}
        ${row(st.status?.background_tasks !== false, x('sec.background'), x('sec.backgroundHint'))}
      </ul>`)}
      ${section(x('sec.secrets'), x('sec.secretsSub'), html`<ul class="ai5-checks">${uniq.map((v) => row(v.set, v.k, v.what))}
        ${row(st.status?.byok_secret, 'AF_BYOK_SECRET', x('sec.byokSecretHint'))}</ul><p class="ai4-small">${x('sec.secretsWhere')}</p>`)}
      ${section(x('sec.byok'), x('sec.byokSub'), html`<ul class="ai5-list">${st.providers.map((p) => html`<li>${ok(p.allow_byok)} ${pName(p.id)} — ${p.allow_byok ? x('sec.byokAllowed') : x('sec.byokOff')}</li>`)}</ul>
        <p class="ai4-small">${x('sec.byokPlans', { l: st.plans.filter((p) => p.allow_byok).map((p) => p.label || p.id).join(', ') || '—' })}</p>`)}
    </div>`);
  }

  function paint() { ({ overview, providers, models, specialists, routing, usage, security })[st.tab](); }
  go(st.tab);
}
