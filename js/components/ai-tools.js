// =====================================================================
// AF STUDIO Phase 4.2 — AF AI composer tools: model picker, reasoning level, "+" menu (attachments + specialists),
// attachment chips with upload progress, specialist task cards with real files (results area).
// Everything shown comes from the server registry / the user's own Ollama; nothing is invented.
// =====================================================================
import { t } from '../core/i18n.js';
import { html, raw, icon, toast, modal, fmtSize, fmtRelative, $, $$ } from '../core/ui.js';
import { supabase, callFunction } from '../lib/supabase.js';
import { auth } from '../core/auth.js';
import * as WS from '../core/ws-api.js';
import { getLocal, isReady } from '../core/ollama.js';
import { extractText, kindOf, ext as extOf } from '../core/attach.js';
import { checkUpload } from '../core/ws-model.js';
import * as EX from '../core/exporters.js';
import { sanitizeHtml } from '../core/ws-sanitize.js';

export const LEVELS = ['low', 'normal', 'medium', 'high', 'max'];
export const SPECIALISTS = ['general', 'presentation', 'website', 'image', 'document', 'spreadsheet', 'research', 'coding'];
export const TASK_SPECIALISTS = ['presentation', 'website', 'image', 'document', 'spreadsheet', 'research'];
const PNAME = { gemini: 'Gemini', groq: 'Groq', openrouter: 'OpenRouter', openai: 'OpenAI', anthropic: 'Anthropic', pollinations: 'Pollinations', ollama_hosted: 'AF Ollama', ollama_local: 'Ollama' };
export const providerName = (id) => PNAME[id] || id;
const I = (p) => raw(`<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`);
const IC = {
  brain: I('<path d="M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 6 1V5a2 2 0 0 0-3-1zM15 4a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-6 1"/>'),
  chip: I('<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3"/>'),
  clip: I('<path d="m21 11-8.5 8.5a5 5 0 0 1-7-7L14 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L15 7"/>'),
  star: I('<path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/>'),
  starOn: raw('<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/></svg>'),
  stop: raw('<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/></svg>'),
  eye: I('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
  chevDown: I('<path d="M6 9l6 6 6-6"/>'),
  globe: I('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.8 3.9 5.8 3.9 9s-1.3 6.2-3.9 9c-2.6-2.8-3.9-5.8-3.9-9S9.4 5.8 12 3Z"/>'),
};
export { IC as AX5_ICONS };
const SPEC_ICON = { presentation: 'wx:slides', website: 'wx:site', image: 'image', document: 'wx:doc', spreadsheet: 'calc', research: 'search', coding: 'builder', general: 'ai' };
import { wxIcon } from '../core/wx-icons.js';
export const specIcon = (id) => { const n = SPEC_ICON[id] || 'ai'; return n.startsWith('wx:') ? wxIcon(n.slice(3)) : icon(n); };

// ---------------------------------------------------------------- model list (cached per session; refreshed in the background by the server)
let catalog = null; let catalogAt = 0; let loading = null;
export async function loadModels(force = false) {
  if (!force && catalog && Date.now() - catalogAt < 5 * 60_000) return catalog;
  if (loading) return loading;
  loading = callFunction('ai-chat', { action: 'models' }).then((r) => { catalog = r; catalogAt = Date.now(); return r; })
    .catch((e) => { catalog = catalog || { platform: [], byok: [], favorites: [], recent: [], error: e.code || 'error' }; return catalog; })
    .finally(() => { loading = null; });
  return loading;
}
export const cachedModels = () => catalog;
const SEL_KEY = () => `af.ai.sel.${auth.user?.id || 'anon'}`;
export function lastSelection() { try { const v = JSON.parse(localStorage.getItem(SEL_KEY()) || 'null'); return v && v.source ? v : { source: 'auto' }; } catch (_) { return { source: 'auto' }; } }
export function rememberSelection(sel) { try { localStorage.setItem(SEL_KEY(), JSON.stringify(sel)); } catch (_) { /* private mode */ } }
const LVL_KEY = () => `af.ai.lvl.${auth.user?.id || 'anon'}`;
export function lastLevel(def = 'normal') { try { const v = localStorage.getItem(LVL_KEY()); return LEVELS.includes(v) ? v : def; } catch (_) { return def; } }
export function rememberLevel(v) { try { localStorage.setItem(LVL_KEY(), v); } catch (_) { /* noop */ } }

/** Model by selection (or null). */
export function findModel(sel, cat = catalog) {
  if (!sel || sel.source === 'auto') return null;
  if (sel.source === 'local') { const l = getLocal(auth.user.id); const m = l.models.find((x) => x.name === sel.model); return m ? { source: 'local', provider: 'ollama_local', id: m.name, name: m.name, vision: m.vision, reasoning: /gpt-oss|deepseek-r1|qwen3|qwq|magistral/i.test(m.name), cost: 'local', availability: isReady({ ...l, model: m.name }) ? 'available' : 'offline' } : null; }
  return [...(cat?.platform || []), ...(cat?.byok || [])].find((m) => m.source === sel.source && m.provider === sel.provider && m.id === sel.model) || null;
}
export function selectionLabel(sel) {
  if (!sel || sel.source === 'auto') return t('ax5.auto');
  const m = findModel(sel);
  return (m?.name || sel.model || '').replace(/^[^/]+\//, '').slice(0, 40);
}
const capChips = (m) => html`${m.vision ? html`<em class="mp-cap">${t('ax5.cap.vision')}</em>` : ''}${m.tools ? html`<em class="mp-cap">${t('ax5.cap.tools')}</em>` : ''}${m.reasoning ? html`<em class="mp-cap">${t('ax5.cap.reasoning')}</em>` : ''}${m.image_gen ? html`<em class="mp-cap is-img">${t('ax5.cap.image')}</em>` : ''}${m.files ? html`<em class="mp-cap">${t('ax5.cap.files')}</em>` : ''}`;
const costChip = (m) => html`<em class="mp-cost mp-cost--${m.cost}">${t('ax5.cost.' + (m.cost || 'unknown'))}</em>`;
const ctxTxt = (n) => (n ? (n >= 1e6 ? Math.round(n / 1e5) / 10 + 'M' : Math.round(n / 1000) + 'K') : '');

/**
 * Model picker popover. onPick({source, provider?, model?}). opts.imageOnly → image-generation models only.
 */
export async function openModelPicker(anchor, { current, onPick, imageOnly = false } = {}) {
  document.querySelector('.mp')?.remove();
  const box = document.createElement('div'); box.className = 'mp'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', t('ax5.pickModel'));
  box.innerHTML = String(html`<div class="mp-head"><label class="mp-search">${icon('search')}<input type="search" placeholder="${t('ax5.searchModels')}" aria-label="${t('ax5.searchModels')}" /></label>
    <div class="mp-filters" role="tablist">${['all', 'recommended', 'free', 'local', 'favorites', 'vision', 'reasoning', 'image'].map((f) => html`<button type="button" class="af-chip" data-f="${f}">${t('ax5.f.' + f)}</button>`)}</div></div>
    <div class="mp-list" data-list><p class="mp-empty">${t('common.loading')}</p></div>
    <footer class="mp-foot"><a class="af-link" href="#/ai-settings">${t('ax5.manageModels')}</a><span data-count></span></footer>`);
  document.body.appendChild(box);
  const place = () => { const r = anchor.getBoundingClientRect(); const w = Math.min(460, window.innerWidth - 16); box.style.width = w + 'px'; box.style.left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) + 'px'; const h = box.offsetHeight; box.style.top = (r.top - h - 8 > 8 ? r.top - h - 8 : r.bottom + 8) + 'px'; };
  place();
  let filter = imageOnly ? 'image' : 'all'; let q = '';
  const close = () => { box.remove(); document.removeEventListener('mousedown', onDoc, true); document.removeEventListener('keydown', onKey, true); window.removeEventListener('resize', place); };
  const onDoc = (e) => { if (!box.contains(e.target) && !anchor.contains(e.target)) close(); };
  const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); anchor.focus(); } };
  setTimeout(() => { document.addEventListener('mousedown', onDoc, true); document.addEventListener('keydown', onKey, true); window.addEventListener('resize', place); }, 0);
  const cat = await loadModels();
  if (!box.isConnected) return;
  const local = getLocal(auth.user.id);
  const locals = local.enabled ? local.models.map((m) => ({ source: 'local', provider: 'ollama_local', id: m.name, name: m.name, description: [m.family, m.params, m.quant].filter(Boolean).join(' · '), vision: m.vision, reasoning: /gpt-oss|deepseek-r1|qwen3|qwq|magistral/i.test(m.name), tools: false, cost: 'local', availability: local.connected ? 'available' : 'offline' })) : [];
  const all = [...(cat.platform || []), ...(cat.byok || []), ...locals];
  const favKey = (m) => `${m.source}|${m.provider}|${m.id}`;
  const favs = new Set((cat.favorites || []).map((f) => `${f.source}|${f.provider}|${f.model_id}`));
  const recent = (cat.recent || []).map((r) => all.find((m) => favKey(m) === `${r.source}|${r.provider}|${r.model_id}`)).filter(Boolean);
  const isCur = (m) => current && current.source === m.source && (current.model === m.id) && (m.source === 'local' || current.provider === m.provider);
  function row(m) {
    const off = m.availability && m.availability !== 'available';
    return html`<div class="mp-item ${isCur(m) ? 'is-on' : ''} ${off ? 'is-off' : ''}" role="option" aria-selected="${isCur(m)}">
      <button type="button" class="mp-item__main" data-pick="${favKey(m)}" ${off ? 'aria-disabled="true"' : ''}>
        <span class="mp-item__name"><b>${m.name}</b>${costChip(m)}</span>
        <small>${providerName(m.provider)}${m.source === 'byok' ? ' · ' + t('ax4.ownKey') : ''}${m.context ? ' · ' + ctxTxt(m.context) : ''}${off ? ' · ' + t('ax5.av.' + m.availability) : ''}</small>
        <span class="mp-caps">${capChips(m)}</span></button>
      ${m.source !== 'local' ? html`<button type="button" class="mp-fav ${favs.has(favKey(m)) ? 'is-on' : ''}" data-fav="${favKey(m)}" aria-label="${t('w3.c.fav')}">${favs.has(favKey(m)) ? IC.starOn : IC.star}</button>` : ''}</div>`;
  }
  function paint() {
    $$('[data-f]', box).forEach((b) => b.classList.toggle('is-on', b.dataset.f === filter));
    const s = q.trim().toLowerCase();
    let list = all.filter((m) => !s || `${m.name} ${m.id} ${m.provider} ${m.description || ''}`.toLowerCase().includes(s));
    list = list.filter((m) => (filter === 'image' ? m.image_gen : imageOnly ? m.image_gen : !m.image_gen || filter === 'all'));
    if (filter === 'free') list = list.filter((m) => ['free', 'free_tier', 'local'].includes(m.cost));
    if (filter === 'local') list = list.filter((m) => m.source === 'local');
    if (filter === 'favorites') list = list.filter((m) => favs.has(favKey(m)));
    if (filter === 'vision') list = list.filter((m) => m.vision);
    if (filter === 'reasoning') list = list.filter((m) => m.reasoning);
    if (filter === 'recommended') list = list.filter((m) => m.recommended);
    const groups = [];
    if (!s && filter === 'all') {
      groups.push({ k: 'auto' });
      const rec = all.filter((m) => m.recommended && !m.image_gen); if (rec.length) groups.push({ k: 'recommended', items: rec });
      if (recent.length) groups.push({ k: 'recent', items: recent.filter((m) => !m.image_gen).slice(0, 5) });
      const fv = all.filter((m) => favs.has(favKey(m)) && !m.image_gen); if (fv.length) groups.push({ k: 'favorites', items: fv });
    }
    const byProv = {}; list.forEach((m) => { const g = m.source === 'local' ? 'local' : m.source === 'byok' ? 'byok:' + m.provider : m.provider; (byProv[g] = byProv[g] || []).push(m); });
    Object.entries(byProv).forEach(([g, items]) => groups.push({ k: g, items: items.sort((a, b) => Number(b.recommended) - Number(a.recommended) || String(a.name).localeCompare(String(b.name))) }));
    $('[data-count]', box).textContent = t('ax5.modelsCount', { n: all.filter((m) => m.availability === 'available').length });
    $('[data-list]', box).innerHTML = String(groups.length ? html`${groups.map((g) => (g.k === 'auto' ? html`<button type="button" class="mp-auto ${!current || current.source === 'auto' ? 'is-on' : ''}" data-pick="auto">${IC.chip}<span><b>${t('ax5.auto')}</b><small>${t('ax5.autoHint')}</small></span></button>`
      : html`<section class="mp-group"><p>${g.k === 'recommended' || g.k === 'recent' || g.k === 'favorites' || g.k === 'local' ? t('ax5.g.' + g.k) : g.k.startsWith('byok:') ? providerName(g.k.slice(5)) + ' · ' + t('ax4.ownKey') : providerName(g.k)}</p>${g.items.slice(0, 120).map(row)}</section>`))}`
      : html`<p class="mp-empty">${cat.error === 'not_installed' ? t('ax5.notInstalled') : all.length ? t('cp.nothing') : t('ax5.noModels')}</p>`);
    $$('[data-pick]', box).forEach((b) => b.addEventListener('click', () => {
      if (b.dataset.pick === 'auto') { close(); onPick({ source: 'auto' }); return; }
      const m = all.find((x) => favKey(x) === b.dataset.pick); if (!m) return;
      if (m.availability && m.availability !== 'available') { toast(t('ax5.av.' + m.availability) + (m.availability === 'offline' ? ' — ' + t('ax4.localFirst') : ''), 'err', 5000); return; }
      close(); onPick({ source: m.source, provider: m.provider, model: m.id });
      if (m.source !== 'local') supabase.from('ai_user_models').upsert({ user_id: auth.user.id, source: m.source, provider: m.provider, model_id: m.id, used_at: new Date().toISOString(), favorite: favs.has(favKey(m)) }).then(() => {}, () => {});
    }));
    $$('[data-fav]', box).forEach((b) => b.addEventListener('click', async (e) => {
      e.stopPropagation(); const [source, provider, ...rest] = b.dataset.fav.split('|'); const model = rest.join('|'); const on = !favs.has(b.dataset.fav);
      const { error } = await supabase.from('ai_user_models').upsert({ user_id: auth.user.id, source, provider, model_id: model, favorite: on });
      if (error) { toast(t('ax4.saveError'), 'err'); return; }
      if (on) favs.add(b.dataset.fav); else favs.delete(b.dataset.fav);
      catalog.favorites = [...favs].map((k) => { const [s2, p2, ...r2] = k.split('|'); return { source: s2, provider: p2, model_id: r2.join('|'), favorite: true }; });
      paint();
    }));
  }
  $('input', box).addEventListener('input', (e) => { q = e.target.value; paint(); });
  $$('[data-f]', box).forEach((b) => b.addEventListener('click', () => { filter = b.dataset.f; paint(); }));
  paint(); place(); $('input', box).focus();
}

/** Reasoning popover. onPick(level). model = selected model meta (or null for auto). */
export function openLevelPicker(anchor, { current, model, onPick }) {
  document.querySelector('.mp')?.remove();
  const box = document.createElement('div'); box.className = 'mp mp--lvl'; box.setAttribute('role', 'menu');
  const note = !model ? t('ax5.lvlAuto') : !model.reasoning ? t('ax5.lvlNone') : model.source === 'local' ? t('ax5.lvlLocal') : (model.reasoning_params || []).includes('effort') ? t('ax5.lvlEffort') : (model.reasoning_params || []).includes('level') ? t('ax5.lvlTwo') : t('ax5.lvlBudget');
  box.innerHTML = String(html`<p class="mp-note">${IC.brain}<span>${note}</span></p>${LEVELS.map((l) => html`<button type="button" role="menuitemradio" class="mp-lvl ${current === l ? 'is-on' : ''}" aria-checked="${current === l}" data-l="${l}"><b>${t('ax5.lvl.' + l)}</b><small>${t('ax5.lvlHint.' + l)}</small></button>`)}
    <p class="mp-note mp-note--small">${t('ax5.lvlPrivacy')}</p>`);
  document.body.appendChild(box);
  const r = anchor.getBoundingClientRect(); const w = Math.min(320, window.innerWidth - 16); box.style.width = w + 'px';
  box.style.left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) + 'px'; const h = box.offsetHeight; box.style.top = (r.top - h - 8 > 8 ? r.top - h - 8 : r.bottom + 8) + 'px';
  const close = () => { box.remove(); document.removeEventListener('mousedown', onDoc, true); };
  const onDoc = (e) => { if (!box.contains(e.target) && !anchor.contains(e.target)) close(); };
  setTimeout(() => document.addEventListener('mousedown', onDoc, true), 0);
  $$('[data-l]', box).forEach((b) => b.addEventListener('click', () => { close(); onPick(b.dataset.l); }));
  $('[data-l]', box)?.focus();
}

// ---------------------------------------------------------------- attachments
export const ATTACH_ACCEPT = '.pdf,.txt,.md,.csv,.json,.docx,.xlsx,.pptx,.odt,.ods,.odp,.png,.jpg,.jpeg,.webp,.gif';
/**
 * Attachment tray. Each item: { id, name, ext, size, state: 'reading'|'uploading'|'ready'|'error', progress, file_id, kind, text, truncated, error }.
 * Files are uploaded to the user's workspace (private bucket, RLS) and read locally for their text.
 */
export function createTray(el, { onChange } = {}) {
  let items = [];
  const paint = () => {
    el.hidden = !items.length;
    el.innerHTML = String(html`${items.map((a) => html`<span class="at at--${a.state}" title="${a.error || a.name}">
      <span class="at__ext">${(a.ext || '?').toUpperCase().slice(0, 4)}</span><span class="at__name">${a.name}</span>
      <small>${a.state === 'uploading' ? Math.round(a.progress * 100) + '%' : a.state === 'reading' ? t('ax5.reading') : a.state === 'error' ? t('ax5.atErr') : a.kind === 'image' ? t('ax5.atImage') : a.kind === 'text' ? (a.truncated ? t('ax5.atTruncated') : t('ax5.atReady')) : t('ax5.atNoText')}</small>
      ${a.state !== 'uploading' ? html`<button type="button" data-rm="${a.id}" aria-label="${t('common.remove')}">${icon('x')}</button>` : ''}
      <i style="--p:${Math.round((a.progress || 0) * 100)}%"></i></span>`)}`);
    $$('[data-rm]', el).forEach((b) => b.addEventListener('click', () => { items = items.filter((x) => x.id !== b.dataset.rm); paint(); onChange?.(); }));
    onChange?.();
  };
  const update = (id, patch) => { const a = items.find((x) => x.id === id); if (a) { Object.assign(a, patch); paint(); } };
  async function addFiles(files) {
    for (const f of Array.from(files || []).slice(0, 8)) {
      if (items.length >= 8) { toast(t('ax5.atMax'), 'info'); break; }
      const id = 'a' + Math.random().toString(36).slice(2, 9);
      const v = checkUpload(f);
      if (v.error) { toast(`${f.name}: ${t(v.error, { mb: v.mb })}`, 'err', 6000); continue; }
      items.push({ id, name: f.name, ext: extOf(f.name), size: f.size, state: 'uploading', progress: 0, kind: kindOf(f.name) }); paint();
      const read = extractText(f).then((r) => { update(id, { kind: r.kind, text: r.text, truncated: !!r.truncated, readCode: r.code || null }); return r; });
      const up = WS.uploadFile(f, { onProgress: (p) => update(id, { progress: p }) });
      try { const row = await up.promise; await read; update(id, { state: 'ready', file_id: row.id, progress: 1 }); }
      catch (e) { update(id, { state: 'error', error: t(e.i18n || 'errors.generic', { mb: e.mb }) }); }
    }
  }
  async function addExisting(rows) {
    for (const f of rows.slice(0, 8 - items.length)) {
      const id = 'a' + Math.random().toString(36).slice(2, 9);
      items.push({ id, name: f.name, ext: f.ext, size: f.size, state: 'reading', progress: 1, file_id: f.id, kind: kindOf(f.name) }); paint();
      if (kindOf(f.name) === 'image') { update(id, { state: 'ready', kind: 'image' }); continue; }
      try {
        const url = await WS.fileUrl(f); const blob = await (await fetch(url)).blob();
        const r = await extractText(blob, f.name); update(id, { state: 'ready', kind: r.kind, text: r.text, truncated: !!r.truncated, readCode: r.code || null });
      } catch (_) { update(id, { state: 'ready', kind: 'unsupported' }); }
    }
  }
  return {
    addFiles, addExisting,
    busy: () => items.some((a) => a.state === 'uploading' || a.state === 'reading'),
    count: () => items.length,
    images: () => items.filter((a) => a.state === 'ready' && a.kind === 'image').length,
    payload: () => items.filter((a) => a.state === 'ready' && a.file_id).map((a) => ({ file_id: a.file_id, name: a.name, ext: a.ext, kind: a.kind, text: a.kind === 'text' ? a.text : undefined, truncated: a.truncated })),
    meta: () => items.filter((a) => a.state === 'ready' && a.file_id).map((a) => ({ file_id: a.file_id, name: a.name, ext: a.ext, kind: a.kind })),
    clear: () => { items = []; paint(); },
  };
}
/** Dialog: pick existing workspace files (projects, documents' files). */
export async function pickWorkspaceFiles() {
  let files = []; let projects = [];
  try { [files, projects] = await Promise.all([WS.listFiles({ limit: 500 }), WS.listProjects()]); } catch (e) { toast(t(e.i18n || 'errors.generic'), 'err'); return []; }
  const pm = new Map(projects.map((p) => [p.id, p.title]));
  const body = document.createElement('div'); let q = ''; const chosen = new Set();
  const paint = () => {
    const s = q.toLowerCase(); const list = files.filter((f) => !s || f.name.toLowerCase().includes(s)).slice(0, 200);
    body.innerHTML = String(html`<label class="wx-filter">${icon('search')}<input type="search" data-q value="${q}" placeholder="${t('w3.fl.filter')}" /></label>
      <div class="pf-list">${list.length ? list.map((f) => html`<label class="pf-row ${kindOf(f.name) === 'unsupported' ? 'is-off' : ''}"><input type="checkbox" value="${f.id}" ${chosen.has(f.id) ? 'checked' : ''} ${kindOf(f.name) === 'unsupported' ? 'disabled' : ''} />
        <span><b>${f.name}</b><small>${(f.ext || '').toUpperCase()} · ${fmtSize(f.size)} · ${pm.get(f.project_id) || t('w3.c.noProject')} · ${fmtRelative(f.created_at)}</small></span></label>`) : html`<p class="wxo-note">${t('w3.fl.empty')}</p>`}</div>`);
    const inp = $('[data-q]', body); inp.addEventListener('input', (e) => { q = e.target.value; paint(); $('[data-q]', body).focus(); $('[data-q]', body).setSelectionRange(q.length, q.length); });
    $$('input[type=checkbox]', body).forEach((c) => c.addEventListener('change', () => { if (c.checked) chosen.add(c.value); else chosen.delete(c.value); }));
  };
  paint();
  const ok = await modal({ title: t('ax5.fromFiles'), body, size: 'md', actions: [{ label: t('common.cancel'), value: false }, { label: t('ax5.attach'), primary: true, value: true }] });
  return ok ? files.filter((f) => chosen.has(f.id)) : [];
}

// ---------------------------------------------------------------- tasks: cards, polling, export to real files
const exporting = new Set();
const FMT_OF = { presentation: ['pptx', 'pdf'], document: ['docx', 'pdf', 'md'], research: ['docx', 'pdf', 'md'], spreadsheet: ['xlsx', 'csv'], website: ['zip'] };
async function exportTask(task) {
  if (exporting.has(task.id)) return; exporting.add(task.id);
  const lock = 'af.task.exp.' + task.id;
  try { const at = Number(localStorage.getItem(lock) || 0); if (Date.now() - at < 120_000) return; localStorage.setItem(lock, String(Date.now())); } catch (_) { /* noop */ }
  const spec = task.result?.spec; const kind = task.specialist; const sources = task.result?.sources || [];
  const base = (spec?.title || spec?.name || task.title || kind).slice(0, 70);
  const blobs = [];
  try {
    if (kind === 'presentation') { blobs.push([EX.safeFile(base, 'pptx'), await EX.buildPptx(spec)]); blobs.push([EX.safeFile(base, 'pdf'), await EX.buildSlidesPdf(spec)]); }
    if (kind === 'document' || kind === 'research') {
      blobs.push([EX.safeFile(base, 'docx'), EX.buildDocx(spec, { sources })]);
      blobs.push([EX.safeFile(base, 'md'), new Blob([EX.docMarkdown(spec, sources)], { type: 'text/markdown' })]);
      try { blobs.push([EX.safeFile(base, 'pdf'), await EX.buildDocPdf(spec, sources)]); } catch (e) { console.warn('[pdf]', e); }
    }
    if (kind === 'spreadsheet') { blobs.push([EX.safeFile(base, 'xlsx'), EX.buildXlsx(spec)]); blobs.push([EX.safeFile(base, 'csv'), EX.buildCsv(spec)]); }
    if (kind === 'website') blobs.push([EX.safeFile(spec.name || base, 'zip'), EX.buildSiteZip(spec)]);
    const ids = [];
    for (const [name, blob] of blobs) {
      const file = new File([blob], name, { type: blob.type });
      const row = await WS.uploadFile(file).promise; ids.push(row.id);
    }
    const { error } = await supabase.rpc('ai_task_attach', { p_task: task.id, p_files: ids });
    if (error) throw error;
  } catch (e) {
    console.error('[task export]', e);
    toast(t('ax5.exportFailed') + (e?.message ? ` [${String(e.message).slice(0, 100)}]` : ''), 'err', 9000);
    try { localStorage.removeItem(lock); } catch (_) { /* noop */ }
    throw e;
  } finally { exporting.delete(task.id); }
}
const errText = (code) => { const c = code || 'generic'; const a5 = t('ax5.err.' + c); if (a5 !== 'ax5.err.' + c) return a5; const a4 = t('ax4.err.' + c); return a4 !== 'ax4.err.' + c ? a4 : t('ax5.err.generic'); };
const STAGES = { searching: 'ax5.st.searching', prompting: 'ax5.st.prompting', rendering: 'ax5.st.rendering', saving: 'ax5.st.saving', generating: 'ax5.st.generating', validating: 'ax5.st.validating', repairing: 'ax5.st.repairing', export: 'ax5.st.export', queued: 'ax5.st.queued', done: 'ax5.st.done', error: 'ax5.st.error', cancelled: 'ax5.st.cancelled' };
export const fmtElapsed = (ms) => (ms < 1000 ? '<1 с' : ms < 60000 ? Math.round(ms / 1000) + ' с' : Math.round(ms / 60000) + ' мин');
/** Live activity timeline for one task: lists ONLY the stages the server actually reported in task.stages —
 *  no predicted/fabricated steps for stages this specialist might never reach (e.g. 'prompting' only ever
 *  happens for image tasks). Each real stage gets done/now/error and the elapsed time between its real
 *  timestamp and the next one; the only non-real addition is a terminal "export" marker, and only once the
 *  server itself says the result is ready. Expand/collapse keeps the card compact. */
function timelineHtml(task, expanded) {
  const st = task.status; const running = st === 'queued' || st === 'running';
  const seen = (task.stages || []).map((s) => ({ stage: s.stage, at: s.at }));
  const items = seen.map((s, i) => {
    const isLast = i === seen.length - 1;
    const status = !isLast ? 'done' : st === 'error' ? 'error' : st === 'cancelled' ? 'error' : running ? 'now' : 'done';
    const next = i + 1 < seen.length ? seen[i + 1].at : (isLast && running ? new Date().toISOString() : null);
    const elapsed = next ? fmtElapsed(Math.max(0, Date.parse(next) - Date.parse(s.at))) : null;
    return { stage: s.stage, status, elapsed };
  });
  if (!items.length && (running || st === 'queued')) items.push({ stage: 'queued', status: 'now', elapsed: null });
  if ((st === 'done' || st === 'ready') && !items.some((x) => x.stage === 'export')) items.push({ stage: 'export', status: 'done', elapsed: null });
  const ICN = { done: '✓', now: '', error: '!' };
  return html`<ol class="tk__timeline ${expanded ? 'is-open' : ''}">${items.map((x) => html`
    <li class="tk__step tk__step--${x.status}"><span class="tk__dot">${x.status === 'now' ? html`<i class="tk__spin"></i>` : ICN[x.status]}</span>
      <span class="tk__label">${t(STAGES[x.stage] || x.stage)}</span>
      ${x.elapsed ? html`<small class="tk__time">${x.elapsed}</small>` : ''}
      <small class="tk__state">${t('ax5.tl.' + x.status)}</small></li>`)}
  </ol>`;
}
export function taskCardHtml(task, files = [], thumbs = {}, expanded = true) {
  const st = task.status; const running = st === 'queued' || st === 'running' || st === 'ready';
  const route = task.result?.route; const model = task.model || route?.model;
  const started = task.created_at ? Date.parse(task.created_at) : null;
  const ended = ['done', 'ready', 'error', 'cancelled'].includes(st) && task.updated_at ? Date.parse(task.updated_at) : null;
  const totalElapsed = started ? fmtElapsed((ended || Date.now()) - started) : null;
  return html`<div class="tk tk--${st}" data-task="${task.id}">
    <header class="tk__head"><span class="tk__ico">${specIcon(task.specialist)}</span><span class="tk__t"><b>${task.title || t('ax5.sp.' + task.specialist)}</b>
      <small>${t('ax5.sp.' + task.specialist)}${model ? ' · ' + providerName(task.provider || route?.provider) + ' · ' + model : ''}${totalElapsed ? ' · ' + totalElapsed : ''}</small></span>
      ${running && st !== 'ready' ? html`<button type="button" class="af-link" data-task-cancel="${task.id}">${t('common.cancel')}</button>` : ''}
      <button type="button" class="tk__toggle" data-task-toggle aria-expanded="${expanded}" aria-label="${t('ax5.tl.toggle')}">${raw(IC.chevDown)}</button></header>
    ${timelineHtml(task, expanded)}
    ${st === 'error' ? html`<p class="tk__err">${errText(task.error_code)}${task.error_detail ? html` <small>[${task.error_detail}]</small>` : ''}</p>` : ''}
    ${task.result?.warnings?.length ? html`<p class="tk__note">${t('ax5.taskWarnings')}</p>` : ''}
    ${files.length ? html`<div class="tk__files">${files.map((f) => html`<div class="tk__file">${thumbs[f.path] ? html`<img src="${thumbs[f.path]}" alt="" loading="lazy" />` : html`<span class="at__ext">${(f.ext || '').toUpperCase()}</span>`}
      <span><b>${f.name}</b><small>${fmtSize(f.size)} · ${(f.ext || '').toUpperCase()}</small></span>
      <button type="button" class="wx-btn" data-dl="${f.id}">${icon('download')}<span>${t('common.download')}</span></button></div>`)}</div>
      <div class="af-row tk__acts">${task.result?.spec || task.specialist === 'image' ? html`<button type="button" class="wx-btn" data-preview="${task.id}">${IC.eye}<span>${t('ax5.preview')}</span></button>` : ''}
        ${task.specialist === 'website' ? html`<button type="button" class="wx-btn" data-continue="${task.id}">${icon('builder')}<span>${t('ax5.continueEdit')}</span></button>` : ''}
        <a class="af-link" href="#/files">${t('ax5.inFiles')}</a></div>` : ''}
    ${task.result?.sources?.length ? html`<details class="tk__src"><summary>${IC.globe} ${t('ax.sources')} · ${task.result.sources.length}</summary>${task.result.sources.map((s, i) => html`<a href="${s.url}" target="_blank" rel="noopener noreferrer nofollow">[${i + 1}] ${s.title}</a>`)}</details>` : ''}
  </div>`;
}
/** Renders + keeps a task card live (poll every 2 s while it runs; exports files when the spec is ready). */
export function mountTask(el, taskId, { onContinue } = {}) {
  let alive = true; let timer = 0; let task = null; let expanded = true;
  const paint = async () => {
    const { data } = await supabase.from('ai_tasks').select('*').eq('id', taskId).maybeSingle();
    if (!alive || !el.isConnected) return;
    if (!data) { el.innerHTML = String(html`<p class="tk__err">${t('ax5.taskGone')}</p>`); return; }
    task = data;
    let files = []; let thumbs = {};
    if (task.files?.length) {
      const { data: fs } = await supabase.from('ws_files').select('id,name,ext,size,path,project_id').in('id', task.files);
      files = (fs || []).sort((a, b) => FMT_ORDER(a.ext) - FMT_ORDER(b.ext)); thumbs = await WS.fileThumbs(files).catch(() => ({}));
    }
    if (!alive) return;
    el.innerHTML = String(taskCardHtml(task, files, thumbs, expanded));
    bind(files);
    if (task.status === 'ready' && task.result?.spec) {
      exportTask(task).then(() => setTimeout(paint, 300), () => {
        el.querySelector('.tk__acts, .tk__note')?.insertAdjacentHTML('afterend', String(html`<button type="button" class="wx-btn" data-retry-export>${t('ax5.retryExport')}</button>`));
        el.querySelector('[data-retry-export]')?.addEventListener('click', () => { try { localStorage.removeItem('af.task.exp.' + task.id); } catch (_) { /* noop */ } paint(); });
      });
    }
    // live while running: 2 s ticks keep the timeline/elapsed time moving; once settled, stop polling the DB
    if (['queued', 'running'].includes(task.status)) { clearTimeout(timer); timer = setTimeout(paint, 2000); }
  };
  const bind = (files) => {
    $$('[data-dl]', el).forEach((b) => b.addEventListener('click', async () => {
      const f = files.find((x) => x.id === b.dataset.dl); const url = f && await WS.fileUrl(f, { download: true });
      if (!url) { toast(t('errors.generic'), 'err'); return; }
      const a = document.createElement('a'); a.href = url; a.download = f.name; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove();
    }));
    $('[data-task-cancel]', el)?.addEventListener('click', async () => { await supabase.rpc('ai_task_cancel', { p_task: taskId }); paint(); });
    $('[data-preview]', el)?.addEventListener('click', () => previewTask(task, files));
    $('[data-continue]', el)?.addEventListener('click', () => onContinue?.(task));
    $('[data-task-toggle]', el)?.addEventListener('click', () => { expanded = !expanded; paint(); });
  };
  paint();
  return () => { alive = false; clearTimeout(timer); };
}
const FMT_ORDER = (e) => ['pptx', 'docx', 'xlsx', 'zip', 'pdf', 'md', 'csv', 'png', 'jpg', 'webp'].indexOf(e) + 1 || 99;

/** Previews: slides (canvas), document (sanitised HTML), spreadsheet (table), website (sandboxed frame), image. */
export async function previewTask(task, files = []) {
  const spec = task.result?.spec; const kind = task.specialist;
  const body = document.createElement('div'); body.className = 'pv pv--' + kind;
  if (kind === 'presentation' && spec) {
    body.innerHTML = String(html`<div class="pv-slides">${spec.slides.map((s, i) => html`<figure><canvas data-s="${i}"></canvas><figcaption>${i + 1}. ${s.title}${s.notes ? html`<small>${s.notes.slice(0, 220)}</small>` : ''}</figcaption></figure>`)}</div>`);
    $$('canvas', body).forEach((c) => EX.drawSlide(c, spec.slides[+c.dataset.s], spec.theme, +c.dataset.s, spec.slides.length));
  } else if ((kind === 'document' || kind === 'research') && spec) {
    const md = EX.docMarkdown(spec, task.result?.sources || []);
    const { md: render } = await import('../core/ui.js');
    body.innerHTML = String(html`<article class="af-md pv-doc">${render(md)}</article>`);
  } else if (kind === 'spreadsheet' && spec) {
    body.innerHTML = String(html`${spec.sheets.map((sh) => html`<h4>${sh.name}</h4><div class="af-table-wrap"><table class="af-table pv-sheet"><thead><tr>${sh.columns.map((c) => html`<th>${c.header}</th>`)}</tr></thead>
      <tbody>${sh.rows.slice(0, 200).map((r) => html`<tr>${r.map((v) => html`<td>${v && typeof v === 'object' ? '=' + v.f : v ?? ''}</td>`)}</tr>`)}</tbody></table></div>`)}`);
  } else if (kind === 'website' && spec) {
    body.innerHTML = String(html`<div class="pv-site"><div class="af-row pv-site__bar">${spec.files.filter((f) => /\.html?$/.test(f.path)).map((f) => html`<button type="button" class="af-chip" data-page="${f.path}">${f.path}</button>`)}
      <span class="pv-site__note">${t('ax5.previewSandbox')}</span></div><iframe class="pv-frame" sandbox="allow-scripts" src="preview.html" title="${t('ax5.preview')}" referrerpolicy="no-referrer"></iframe></div>`);
    const frame = $('iframe', body); let page = spec.entry || 'index.html';
    const send = () => frame.contentWindow?.postMessage({ type: 'af-preview', html: EX.sitePreviewHtml(spec, page) }, '*');
    const onMsg = (e) => { if (e.source === frame.contentWindow && e.data?.type === 'af-preview-ready') send(); };
    window.addEventListener('message', onMsg);
    $$('[data-page]', body).forEach((b) => b.addEventListener('click', () => { page = b.dataset.page; send(); }));
    setTimeout(() => { if (!body.isConnected) window.removeEventListener('message', onMsg); }, 600000);
  } else if (kind === 'image') {
    const imgs = files.filter((f) => ['png', 'jpg', 'jpeg', 'webp'].includes(f.ext));
    const urls = await WS.fileThumbs(imgs).catch(() => ({}));
    body.innerHTML = String(html`${imgs.map((f) => html`<img class="pv-img" src="${urls[f.path] || ''}" alt="${task.result?.prompt || ''}" />`)}${task.result?.prompt ? html`<p class="tk__note">${t('ax5.prompt')}: ${task.result.prompt}</p>` : ''}`);
  } else body.innerHTML = String(html`<p class="wxo-note">${t('ax5.noPreview')}</p>`);
  modal({ title: task.title || t('ax5.sp.' + kind), body, size: 'xl' });
}
export { sanitizeHtml };
