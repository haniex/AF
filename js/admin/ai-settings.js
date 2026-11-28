// AF ADMIN — AI: general switches + Phase 4.1 infrastructure (providers, models, routing, plans,
// credits, provider health, aggregate usage and estimated costs). API keys are never shown: the server only
// reports whether the secret of a provider is set.
import { html, toast, fmtDate, fmtDateTime, fmtRelative, errorState, emptyState, $, $$, setBusy } from '../core/ui.js';
import { supabase, callFunction } from '../lib/supabase.js';
import { t } from '../core/i18n.js';
import { a } from './i18n.js';

const TIERS = ['simple', 'medium', 'complex'];
const num = (v) => (v === '' || v == null ? null : Number(v));

export async function render(el) {
  const { data: s, error } = await supabase.from('ai_settings').select('*').eq('id', 1).maybeSingle();
  if (error || !s) { el.innerHTML = String(errorState(error?.message)); return; }
  const [{ data: usage }, prov, rout, plans] = await Promise.all([
    supabase.from('ai_usage').select('day,count').order('day', { ascending: false }).limit(500),
    supabase.from('ai_providers').select('*').order('priority'), supabase.from('ai_routing').select('*').eq('id', 1).maybeSingle(), supabase.from('ai_plans').select('*'),
  ]);
  const installed = !prov.error && !plans.error;
  const byDay = {}; (usage || []).forEach((u) => { byDay[u.day] = (byDay[u.day] || 0) + u.count; });
  el.innerHTML = String(html`<div class="ai4a">
    <div class="af-grid af-grid--2">
      <form class="af-card" data-f>
        <h3 class="af-h3">${t('ax4a.general')}</h3>
        <label class="af-switch"><span>${a('aiEnabled')}</span><input type="checkbox" name="enabled" ${s.enabled ? 'checked' : ''} /></label>
        ${'web_search' in s ? html`<label class="af-switch"><span>${a('aiWeb')}</span><input type="checkbox" name="web_search" ${s.web_search !== false ? 'checked' : ''} /></label>
          <p class="af-muted ai4-small">${a('aiWebHint')}</p>` : html`<p class="af-muted ai4-small">${a('aiWebMigration')}</p>`}
        ${installed ? html`<p class="af-muted ai4-small">${t('ax4a.limitsMoved')}</p>` : html`
          <label class="af-field" style="margin-top:12px"><span>${a('aiModel')}</span><input name="model" value="${s.model}" pattern="[a-z0-9.\\-]+" /></label>
          <label class="af-field"><span>${a('aiDaily')}</span><input type="number" min="0" max="1000" name="daily_limit" value="${s.daily_limit}" /></label>
          <label class="af-field"><span>${a('aiMinute')}</span><input type="number" min="1" max="60" name="per_minute_limit" value="${s.per_minute_limit}" /></label>
          <p class="af-muted ai4-small">${t('ax4a.notInstalled')}</p>`}
        <label class="af-field"><span>${a('aiMaxChars')}</span><input type="number" min="200" max="20000" name="max_input_chars" value="${s.max_input_chars}" /></label>
        <label class="af-field"><span>${a('aiExtra')}</span><textarea name="extra_instructions" rows="5" maxlength="4000">${s.extra_instructions}</textarea></label>
        <p class="af-muted ai4-small">updated ${fmtDateTime(s.updated_at)}</p>
        <button type="submit" class="af-btn af-btn--primary">${a('save')}</button>
      </form>
      <div class="af-card"><h3 class="af-h3">${a('aiUsage')}</h3>
        ${Object.keys(byDay).length ? html`<table class="af-table"><tbody>${Object.entries(byDay).slice(0, 14).map(([d, c]) => html`<tr><td>${fmtDate(d)}</td><td><b>${c}</b></td></tr>`)}</tbody></table>` : emptyState(a('empty'))}</div>
    </div>
    ${installed ? html`
      <section class="af-card ai4a-sec"><header class="ai4a-head"><h3 class="af-h3">${t('ax4a.providers')}</h3><p class="af-muted">${t('ax4a.providersSub')}</p></header><div data-providers></div></section>
      <div class="af-grid af-grid--2">
        <section class="af-card ai4a-sec"><h3 class="af-h3">${t('ax4a.routing')}</h3><div data-routing></div></section>
        <section class="af-card ai4a-sec"><h3 class="af-h3">${t('ax4a.userPlan')}</h3><div data-userplan></div></section>
      </div>
      <section class="af-card ai4a-sec"><h3 class="af-h3">${t('ax4a.plans')}</h3><p class="af-muted ai4-small">${t('ax4a.plansSub')}</p><div data-plans></div></section>
      <section class="af-card ai4a-sec"><h3 class="af-h3">${t('ax4a.health')}</h3><div data-health></div></section>
      <section class="af-card ai4a-sec"><h3 class="af-h3">${t('ax4a.usage')}</h3><p class="af-muted ai4-small">${t('ax4a.usageSub')}</p><div data-usage></div></section>`
    : html`<p class="af-card af-muted">${t('ax4a.notInstalled')}</p>`}
  </div>`);

  $('[data-f]', el).addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.target; const b = $('button[type=submit]', f); setBusy(b, true);
    const patch = { ...(f.web_search ? { web_search: f.web_search.checked } : {}), enabled: f.enabled.checked, max_input_chars: +f.max_input_chars.value, extra_instructions: f.extra_instructions.value,
      ...(f.model ? { model: f.model.value.trim(), daily_limit: +f.daily_limit.value, per_minute_limit: +f.per_minute_limit.value } : {}) };
    const { error: err } = await supabase.from('ai_settings').update(patch).eq('id', 1);
    setBusy(b, false);
    toast(err ? err.message : a('saved'), err ? 'err' : 'ok');
  });
  if (!installed) return;

  let providers = prov.data || []; let status = null;
  const routing = rout.data || { rules: {}, allow_fallback: true, simple_max_chars: 280, complex_min_chars: 1800 };
  try { status = await callFunction('ai-chat', { action: 'admin_status' }); } catch (e) { status = { error: e.code }; }

  // ------------------------------------------------ providers + models
  function paintProviders() {
    const box = $('[data-providers]', el);
    box.innerHTML = String(html`${status?.error ? html`<p class="ai4-warn">${t('ax4a.statusError')} [${status.error}]</p>` : ''}
      ${status && !status.error && !status.byok_secret ? html`<p class="ai4-warn">${t('ax4a.noByokSecret')}</p>` : ''}
      ${providers.map((p) => { const av = status?.providers?.find((x) => x.id === p.id); return html`<form class="ai4a-prov" data-p="${p.id}">
        <div class="ai4a-prov__head">
          <b>${p.label}</b>
          <span class="ai4-tag ${av?.available ? 'is-free' : ''}">${av ? (av.available ? t('ax4a.keySet', { env: p.id === 'ollama_hosted' ? 'OLLAMA_HOSTED_URL' : p.key_env }) : t('ax4a.keyMissing', { env: p.id === 'ollama_hosted' ? 'OLLAMA_HOSTED_URL' : p.key_env })) : '—'}</span>
          <label class="af-check"><input type="checkbox" name="enabled" ${p.enabled ? 'checked' : ''} /> ${t('ax4a.enabled')}</label>
          <label class="af-check"><input type="checkbox" name="allow_byok" ${p.allow_byok ? 'checked' : ''} /> BYOK</label>
          <label class="af-check"><input type="checkbox" name="paid" ${p.paid ? 'checked' : ''} /> ${t('ax4a.paid')}</label>
          <label class="ai4a-num">${t('ax4a.priority')}<input type="number" name="priority" min="0" max="1000" value="${p.priority}" /></label>
          <label class="ai4a-num">${t('ax4a.budget')}<input type="number" name="monthly_budget_usd" min="0" step="0.01" value="${p.monthly_budget_usd}" /></label>
        </div>
        ${p.note ? html`<p class="af-muted ai4-small">${p.note}</p>` : ''}
        <div class="af-table-wrap"><table class="af-table ai4a-models"><thead><tr><th>${t('ax4a.mOn')}</th><th>${t('ax4a.mId')}</th>${TIERS.map((x) => html`<th>${t('ax4a.tier.' + x)}</th>`)}<th>${t('ax4.vision')}</th>${p.kind === 'gemini' ? html`<th>${t('ax4.webShort')}</th>` : ''}<th>${t('ax4a.priceIn')}</th><th>${t('ax4a.priceOut')}</th><th></th></tr></thead>
          <tbody data-models>${(p.models || []).map((m, i) => modelRow(p, m, i))}</tbody></table></div>
        <div class="af-row ai4a-acts">
          <button type="button" class="af-btn af-btn--ghost af-btn--sm" data-add>${t('ax4a.addModel')}</button>
          <button type="button" class="af-btn af-btn--ghost af-btn--sm" data-discover ${av?.available ? '' : 'disabled'}>${t('ax4a.discover')}</button>
          <button type="button" class="af-btn af-btn--ghost af-btn--sm" data-test ${av?.available ? '' : 'disabled'}>${t('ax4a.test')}</button>
          <span class="ai4a-out" data-out></span>
          <button type="submit" class="af-btn af-btn--primary af-btn--sm">${a('save')}</button>
        </div></form>`; })}`);
    $$('[data-p]', box).forEach(bindProvider);
  }
  function modelRow(p, m, i) {
    return html`<tr data-m="${i}"><td><input type="checkbox" data-k="enabled" ${m.enabled !== false ? 'checked' : ''} /></td><td><input class="af-input" data-k="id" value="${m.id || ''}" /></td>
      ${TIERS.map((x) => html`<td><input type="checkbox" data-tier="${x}" ${!m.tiers || m.tiers.includes(x) ? 'checked' : ''} /></td>`)}
      <td><input type="checkbox" data-k="vision" ${m.vision ? 'checked' : ''} /></td>${p.kind === 'gemini' ? html`<td><input type="checkbox" data-k="web" ${m.web ? 'checked' : ''} /></td>` : ''}
      <td><input class="af-input ai4a-price" type="number" min="0" step="0.0001" data-k="price_in" value="${m.price_in ?? ''}" placeholder="—" /></td>
      <td><input class="af-input ai4a-price" type="number" min="0" step="0.0001" data-k="price_out" value="${m.price_out ?? ''}" placeholder="—" /></td>
      <td><button type="button" class="af-icon-btn" data-rm aria-label="${a('deleteConfirm')}">×</button></td></tr>`;
  }
  function readModels(form, p) {
    return $$('[data-m]', form).map((tr) => {
      const g = (k) => $(`[data-k="${k}"]`, tr);
      const tiers = TIERS.filter((x) => $(`[data-tier="${x}"]`, tr).checked);
      return { id: g('id').value.trim(), enabled: g('enabled').checked, tiers: tiers.length === 3 ? undefined : tiers, vision: g('vision').checked, ...(p.kind === 'gemini' ? { web: g('web')?.checked } : {}), price_in: num(g('price_in').value), price_out: num(g('price_out').value) };
    }).filter((m) => /^[\w.:\-/]{1,120}$/.test(m.id));
  }
  function bindProvider(form) {
    const p = providers.find((x) => x.id === form.dataset.p);
    const out = $('[data-out]', form);
    const rebind = () => $$('[data-rm]', form).forEach((b) => { b.onclick = () => b.closest('tr').remove(); });
    rebind();
    $('[data-add]', form).addEventListener('click', () => { $('[data-models]', form).insertAdjacentHTML('beforeend', String(modelRow(p, { id: '', enabled: true }, Date.now()))); rebind(); });
    $('[data-discover]', form).addEventListener('click', async (e) => {
      setBusy(e.currentTarget, true);
      try {
        const r = await callFunction('ai-chat', { action: 'admin_models', provider: p.id });
        const have = new Set(readModels(form, p).map((m) => m.id));
        const fresh = (r.models || []).filter((m) => !have.has(m.id));
        fresh.slice(0, 80).forEach((m) => $('[data-models]', form).insertAdjacentHTML('beforeend', String(modelRow(p, { id: m.id, enabled: false, vision: !!m.vision }, Date.now() + Math.random()))));
        rebind(); out.textContent = t('ax4a.found', { n: r.models?.length || 0, fresh: fresh.length });
      } catch (err) { out.textContent = `${err.code || 'error'}${err.detail ? ': ' + err.detail : ''}`; }
      setBusy(e.currentTarget, false);
    });
    $('[data-test]', form).addEventListener('click', async (e) => {
      const model = readModels(form, p).find((m) => m.enabled)?.id;
      if (!model) { out.textContent = t('ax4a.noModel'); return; }
      setBusy(e.currentTarget, true);
      try { const r = await callFunction('ai-chat', { action: 'admin_test', provider: p.id, model }); out.textContent = t('ax4a.testOk', { model, reply: r.reply, ms: r.latency_ms }); }
      catch (err) { out.textContent = `${model}: ${err.code || 'error'}${err.detail ? ' — ' + err.detail : ''}`; }
      setBusy(e.currentTarget, false); paintHealth();
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target; const b = $('button[type=submit]', f);
      const patch = { enabled: f.enabled.checked, allow_byok: f.allow_byok.checked, paid: f.paid.checked, priority: +f.priority.value || 0, monthly_budget_usd: Math.max(0, Number(f.monthly_budget_usd.value) || 0), models: readModels(f, p) };
      if (patch.paid && !patch.models.some((m) => m.enabled && (m.price_in || m.price_out))) { toast(t('ax4a.paidNeedsPrice'), 'err', 7000); return; }
      setBusy(b, true);
      const { error: err } = await supabase.from('ai_providers').update(patch).eq('id', p.id);
      setBusy(b, false);
      if (err) { toast(err.message, 'err'); return; }
      Object.assign(p, patch); toast(a('saved'), 'ok');
    });
  }

  // ------------------------------------------------ routing
  function paintRouting() {
    const box = $('[data-routing]', el);
    box.innerHTML = String(html`<form data-rf>
      ${TIERS.map((x) => html`<label class="af-field"><span>${t('ax4a.tier.' + x)} — ${t('ax4a.order')}</span><input name="${x}" value="${(routing.rules?.[x] || []).join(', ')}" placeholder="local, groq, gemini" /></label>`)}
      <p class="af-muted ai4-small">${t('ax4a.orderHint')}</p>
      <label class="af-switch"><span>${t('ax4a.fallback')}</span><input type="checkbox" name="allow_fallback" ${routing.allow_fallback ? 'checked' : ''} /></label>
      <label class="af-field"><span>${t('ax4a.simpleMax')}</span><input type="number" name="simple_max_chars" min="20" max="4000" value="${routing.simple_max_chars}" /></label>
      <label class="af-field"><span>${t('ax4a.complexMin')}</span><input type="number" name="complex_min_chars" min="200" max="40000" value="${routing.complex_min_chars}" /></label>
      <button type="submit" class="af-btn af-btn--primary">${a('save')}</button></form>`);
    $('[data-rf]', box).addEventListener('submit', async (e) => {
      e.preventDefault(); const f = e.target; const b = $('button[type=submit]', f);
      const ids = new Set(['local', ...providers.map((p) => p.id)]);
      const rules = Object.fromEntries(TIERS.map((x) => [x, f[x].value.split(/[\s,]+/).map((v) => v.trim()).filter((v) => ids.has(v))]));
      setBusy(b, true);
      const patch = { rules, allow_fallback: f.allow_fallback.checked, simple_max_chars: +f.simple_max_chars.value, complex_min_chars: +f.complex_min_chars.value };
      const { error: err } = await supabase.from('ai_routing').update(patch).eq('id', 1);
      setBusy(b, false); toast(err ? err.message : a('saved'), err ? 'err' : 'ok'); if (!err) { Object.assign(routing, patch); paintRouting(); }
    });
  }

  // ------------------------------------------------ plans
  function paintPlans() {
    const box = $('[data-plans]', el); const list = ['free', 'pro', 'business'].map((id) => (plans.data || []).find((x) => x.id === id)).filter(Boolean);
    box.innerHTML = String(html`<div class="af-table-wrap"><table class="af-table ai4a-plans"><thead><tr><th></th><th>${t('ax4a.pDaily')}</th><th>${t('ax4a.pMinute')}</th><th>${t('ax4a.pTier')}</th><th>${t('ax4a.pPaid')}</th><th>BYOK</th><th>${t('ax4a.pCredits')}</th><th>${t('ax4a.pShared')}</th><th></th></tr></thead>
      <tbody>${list.map((p) => html`<tr data-plan="${p.id}"><td><b>${p.label}</b></td>
        <td><input class="af-input ai4a-price" type="number" min="0" max="100000" name="daily_requests" value="${p.daily_requests}" /></td>
        <td><input class="af-input ai4a-price" type="number" min="1" max="600" name="per_minute" value="${p.per_minute}" /></td>
        <td><select class="ws-select" name="max_tier">${TIERS.map((x) => html`<option value="${x}" ${p.max_tier === x ? 'selected' : ''}>${t('ax4a.tier.' + x)}</option>`)}</select></td>
        <td><input type="checkbox" name="allow_paid" ${p.allow_paid ? 'checked' : ''} /></td><td><input type="checkbox" name="allow_byok" ${p.allow_byok ? 'checked' : ''} /></td>
        <td><input class="af-input ai4a-price" type="number" min="0" step="0.01" name="monthly_credits" value="${p.monthly_credits}" /></td>
        <td><input class="af-input ai4a-price" type="number" min="0" name="shared_daily" value="${p.shared_daily}" ${p.id === 'business' ? '' : 'disabled'} /></td>
        <td><button type="button" class="af-btn af-btn--sm" data-save-plan>${a('save')}</button></td></tr>`)}</tbody></table></div>`);
    $$('[data-save-plan]', box).forEach((b) => b.addEventListener('click', async () => {
      const tr = b.closest('tr'); const v = (n) => $(`[name=${n}]`, tr);
      const patch = { daily_requests: +v('daily_requests').value, per_minute: +v('per_minute').value, max_tier: v('max_tier').value, allow_paid: v('allow_paid').checked, allow_byok: v('allow_byok').checked, monthly_credits: Number(v('monthly_credits').value) || 0, shared_daily: +v('shared_daily').value || 0 };
      setBusy(b, true); const { error: err } = await supabase.from('ai_plans').update(patch).eq('id', tr.dataset.plan); setBusy(b, false);
      toast(err ? err.message : a('saved'), err ? 'err' : 'ok');
    }));
  }
  function paintUserPlan() {
    const box = $('[data-userplan]', el);
    box.innerHTML = String(html`<form data-uf>
      <label class="af-field"><span>Email</span><input type="email" name="email" required /></label>
      <label class="af-field"><span>${t('ax4a.plan')}</span><select class="ws-select" name="plan">${['free', 'pro', 'business'].map((p) => html`<option value="${p}">${p}</option>`)}</select></label>
      <label class="af-field"><span>${t('ax4a.creditsDelta')}</span><input type="number" step="0.01" name="credits" value="0" /></label>
      <label class="af-field"><span>${t('ax4a.team')}</span><input name="team" placeholder="uuid" pattern="[0-9a-fA-F-]{36}" /></label>
      <p class="af-muted ai4-small">${t('ax4a.userPlanHint')}</p>
      <button type="submit" class="af-btn af-btn--primary">${a('save')}</button><p class="ai4a-out" data-uout></p></form>`);
    $('[data-uf]', box).addEventListener('submit', async (e) => {
      e.preventDefault(); const f = e.target; const b = $('button[type=submit]', f); setBusy(b, true);
      const { data, error: err } = await supabase.rpc('ai_admin_set_plan', { p_email: f.email.value.trim(), p_plan: f.plan.value, p_credits_delta: Number(f.credits.value) || 0, p_team: f.team.value.trim() || null });
      setBusy(b, false);
      $('[data-uout]', box).textContent = err ? (/user_not_found/.test(err.message) ? t('ax4a.userNotFound') : err.message) : t('ax4a.userPlanDone', { plan: data.plan, credits: Number(data.credits).toFixed(2) });
    });
  }

  // ------------------------------------------------ health + usage + costs
  async function paintHealth() {
    const box = $('[data-health]', el);
    try { status = await callFunction('ai-chat', { action: 'admin_status' }); } catch (_) { /* keep previous */ }
    const rows = status?.status || [];
    box.innerHTML = String(rows.length ? html`<div class="af-table-wrap"><table class="af-table"><thead><tr><th>${t('ax4a.hProvider')}</th><th>${t('ax4a.hOk')}</th><th>${t('ax4a.hErr')}</th><th>${t('ax4a.hStreak')}</th><th>${t('ax4a.hCooldown')}</th><th>${t('ax4a.hRemaining')}</th></tr></thead>
      <tbody>${rows.map((r) => html`<tr><td><b>${r.provider}</b></td><td>${r.last_ok_at ? fmtRelative(r.last_ok_at) : '—'}</td><td>${r.last_error_at ? html`${fmtRelative(r.last_error_at)}<br /><small class="af-muted">${r.last_error || ''}</small>` : '—'}</td>
        <td>${r.consecutive_errors || 0}</td><td>${r.cooldown_until && Date.parse(r.cooldown_until) > Date.now() ? fmtDateTime(r.cooldown_until) : '—'}</td><td>${r.remaining_requests ?? '—'}${r.remaining_tokens != null ? ' / ' + r.remaining_tokens + ' tok' : ''}</td></tr>`)}</tbody></table></div>`
      : html`<p class="af-muted">${t('ax4a.noHealth')}</p>`);
  }
  async function paintUsage() {
    const box = $('[data-usage]', el);
    const { data, error: err } = await supabase.rpc('ai_admin_usage', { p_days: 30 });
    if (err) { box.innerHTML = String(html`<p class="af-muted">${err.message}</p>`); return; }
    const budget = status?.budget || [];
    const total = (data || []).reduce((n, r) => n + (r.cost_usd == null ? 0 : Number(r.cost_usd)), 0);
    const unknown = (data || []).some((r) => r.cost_usd == null && (r.source === 'platform' || r.source === 'hosted') && r.requests > r.errors);
    box.innerHTML = String(html`${data?.length ? html`<div class="af-table-wrap"><table class="af-table"><thead><tr><th>${t('ax4a.hProvider')}</th><th>${t('ax4a.uModel')}</th><th>${t('ax4a.uSource')}</th><th>${t('ax4a.uReq')}</th><th>${t('ax4a.uErr')}</th><th>${t('ax4a.uUsers')}</th><th>${t('ax4a.uTokens')}</th><th>${t('ax4a.uCost')}</th></tr></thead>
      <tbody>${data.map((r) => html`<tr><td>${r.provider}</td><td>${r.model || '—'}</td><td>${t('ax4.src.' + r.source)}</td><td><b>${r.requests}</b></td><td>${r.errors}</td><td>${r.users}</td><td>${r.tokens_in} / ${r.tokens_out}</td><td>${r.cost_usd == null ? '—' : '$' + Number(r.cost_usd).toFixed(4)}</td></tr>`)}</tbody></table></div>
      <p class="ai4a-total">${t('ax4a.total', { usd: total.toFixed(4) })}${unknown ? ' · ' + t('ax4a.unknownCost') : ''}</p>` : html`<p class="af-muted">${t('ax4a.noUsage')}</p>`}
      ${budget.length ? html`<p class="ai4-small">${t('ax4a.budgetMonth')}: ${budget.map((b) => { const p = providers.find((x) => x.id === b.provider); return `${b.provider} $${Number(b.spent_usd).toFixed(4)} / $${Number(p?.monthly_budget_usd || 0).toFixed(2)}`; }).join(' · ')}</p>` : ''}`);
  }

  paintProviders(); paintRouting(); paintPlans(); paintUserPlan();
  await paintHealth(); await paintUsage();
}
