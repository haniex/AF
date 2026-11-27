// =====================================================================
// AF STUDIO Phase 3 — Документы (#/documents) and Файлы (#/files).
// Scope switch: «Все» (flat list of the whole workspace, with project column) ·
// «Без проекта» and every project (explorer with folders). ?scope=all|none|<projectId>&f=<folder>&open=<file>
// =====================================================================
import { t } from '../core/i18n.js';
import { html, icon, fmtRelative, fmtDateTime, fmtSize, toast, skeleton, $, $$ } from '../core/ui.js';
import { navigate } from '../core/router.js';
import { supabase } from '../lib/supabase.js';
import { auth } from '../core/auth.js';
import * as W from '../core/ws-api.js';
import { sortItems, matches, groupOf, FILE_GROUPS } from '../core/ws-model.js';
import { mountExplorer } from '../components/ws-explorer.js';
import { projectBadge, fileBadge, typeIcon, starBtn, bindStars, bindMenus, toastError, errorNote, uploadMany, bindDropzone, moveDialog, nameDialog, toggleFav } from '../components/ws-ui.js';

export const renderDocuments = (el, ctx) => renderScoped(el, ctx, 'documents');
export const renderFiles = (el, ctx) => renderScoped(el, ctx, 'files');
export const render = renderDocuments;

async function renderScoped(el, { query = {} } = {}, kind) {
  const isFiles = kind === 'files';
  let scope = query.scope || 'all';
  el.innerHTML = String(html`
    <header class="af-page-head wx-page-head"><div><h2>${t(isFiles ? 'w3.fl.title' : 'w3.doc.title')}</h2><p>${t(isFiles ? 'w3.fl.sub' : 'w3.doc.sub')}</p></div>
      <div class="af-row">
        ${isFiles ? html`<a class="wx-btn" href="#/orders/files" data-legacy hidden>${icon('portfolio')}<span>${t('w3.fl.orderFiles')}</span></a>` : ''}
        ${isFiles ? html`<label class="wx-btn wx-btn--primary">${icon('upload')}<span>${t('w3.c.upload')}</span><input type="file" multiple hidden data-up-top /></label>`
          : html`<button type="button" class="wx-btn wx-btn--primary" data-new-top>${icon('plus')}<span>${t('w3.c.newDoc')}</span></button>`}
      </div></header>
    <div class="ws-scope" role="tablist" aria-label="${t('w3.c.project')}" data-scopes></div>
    <div data-pane>${skeleton(4, 'af-skel-row')}</div>`);

  let projects = [];
  try { projects = await W.listProjects(); } catch (e) { $('[data-pane]', el).innerHTML = String(errorNote(e)); return undefined; }
  if (!el.isConnected) return undefined;
  if (scope !== 'all' && scope !== 'none' && !projects.some((p) => p.id === scope)) scope = 'all';
  let sub = null;

  function paintScopes() {
    const act = projects.filter((p) => p.status === 'active' || p.id === scope);
    $('[data-scopes]', el).innerHTML = String(html`
      <button type="button" role="tab" class="ws-scope__i ${scope === 'all' ? 'is-on' : ''}" data-scope="all" aria-selected="${scope === 'all'}">${icon('layers')}<span>${t(isFiles ? 'w3.fl.all' : 'w3.doc.all')}</span></button>
      <button type="button" role="tab" class="ws-scope__i ${scope === 'none' ? 'is-on' : ''}" data-scope="none" aria-selected="${scope === 'none'}">${icon('home')}<span>${t('w3.c.noProject')}</span></button>
      ${act.map((p) => html`<button type="button" role="tab" class="ws-scope__i ${scope === p.id ? 'is-on' : ''}" data-scope="${p.id}" aria-selected="${scope === p.id}">${projectBadge(p, 'ws-pico--xs')}<span>${p.title}</span></button>`)}`);
    $$('[data-scope]', el).forEach((b) => b.addEventListener('click', () => { if (b.dataset.scope !== scope) { scope = b.dataset.scope; go(); } }));
  }
  function setUrl(extra = {}) {
    const qs = new URLSearchParams(); if (scope !== 'all') qs.set('scope', scope); if (extra.f) qs.set('f', extra.f);
    history.replaceState(null, '', `#/${kind}${qs.toString() ? '?' + qs : ''}`);
  }
  function go(extra = {}) {
    sub?.destroy?.(); sub = null;
    paintScopes(); setUrl(extra);
    const pane = $('[data-pane]', el); pane.innerHTML = '';
    const box = document.createElement('div'); pane.appendChild(box);
    if (scope === 'all') { sub = mountFlat(box, kind, projects, extra); return; }
    sub = mountExplorer(box, { kind, projectId: scope === 'none' ? null : scope, folderId: extra.f || null, openId: extra.open || null, onFolder: (f) => setUrl({ f }) });
  }

  $('[data-new-top]', el)?.addEventListener('click', async () => {
    try { const d = await W.createDocument({ projectId: scope !== 'all' && scope !== 'none' ? scope : null }); navigate('/documents/' + d.id); } catch (e) { toastError(e); }
  });
  const upTop = $('[data-up-top]', el);
  upTop?.addEventListener('change', async () => {
    const files = Array.from(upTop.files || []); upTop.value = '';
    const rows = await uploadMany(files, { projectId: scope !== 'all' && scope !== 'none' ? scope : null });
    if (rows.length) { toast(t('w3.fl.uploaded', { n: rows.length }), 'ok', 2000); sub?.reload?.(); }
  });
  if (isFiles) {
    supabase.from('files').select('id', { count: 'exact', head: true }).eq('owner_id', auth.user.id)
      .then(({ count }) => { const a = $('[data-legacy]', el); if (a && count) { a.hidden = false; a.querySelector('span').textContent = t('w3.fl.orderFilesN', { n: count }); } }, () => {});
  }
  go({ f: query.f, open: query.open });
  return () => sub?.destroy?.();
}

/** «Все документы / Все файлы»: one flat list over all projects with filters and sorting. */
function mountFlat(el, kind, projects, extra = {}) {
  const isFiles = kind === 'files';
  const pmap = new Map(projects.map((p) => [p.id, p]));
  let items = []; let favs = new Set(); let thumbs = {}; let q = ''; let sort = isFiles ? 'created' : 'updated'; let group = 'all'; let onlyFav = false; let alive = true;
  el.innerHTML = String(html`<div class="ws-ex" data-ex>
    <div class="ws-ex__bar">
      <div class="af-chips" data-groups></div>
      <div class="ws-ex__tools">
        <label class="wx-filter">${icon('search')}<input type="search" data-q placeholder="${t(isFiles ? 'w3.fl.filter' : 'w3.doc.filter')}" aria-label="${t('w3.c.search')}" /></label>
        <select class="ws-select" data-sort aria-label="${t('w3.c.sort')}">${(isFiles ? ['created', 'name', 'size', 'type'] : ['updated', 'created', 'name']).map((s) => html`<option value="${s}" ${s === sort ? 'selected' : ''}>${t('w3.sort.' + s)}</option>`)}</select>
      </div></div>
    <div class="ws-ex__list" data-list>${skeleton(4, 'af-skel-row')}</div>
    ${isFiles ? html`<p class="ws-ex__drop">${icon('upload')}<span>${t('w3.fl.dropHint', { mb: 50 })}</span></p>` : ''}
  </div>`);
  const listEl = $('[data-list]', el);

  async function load() {
    try {
      const [rows, fv] = await Promise.all([isFiles ? W.listFiles() : W.listDocuments(), W.favorites()]);
      items = rows.filter((x) => !x.project_id || pmap.has(x.project_id)); favs = fv; // items of trashed projects are hidden
      if (isFiles) thumbs = await W.fileThumbs(items.slice(0, 200)).catch(() => ({}));
    } catch (e) { if (alive) listEl.innerHTML = String(errorNote(e)); return; }
    if (!alive) return;
    paint();
    if (extra.open && isFiles) { const f = items.find((x) => x.id === extra.open); extra.open = null; if (f) navigate(f.project_id ? `/projects/${f.project_id}?tab=files&open=${f.id}` : `/files?scope=none&open=${f.id}`); }
  }
  function paint() {
    const groups = isFiles ? ['all', ...Object.keys(FILE_GROUPS), 'other'].filter((g) => g === 'all' || items.some((f) => groupOf(f.ext) === g)) : ['all'];
    if (!groups.includes(group)) group = 'all';
    $('[data-groups]', el).innerHTML = String(html`${groups.map((g) => html`<button type="button" class="af-chip ${g === group && !onlyFav ? 'is-on' : ''}" data-g="${g}">${t(isFiles ? 'w3.fl.g.' + g : 'w3.c.all')}${g === 'all' ? html` <span class="af-num">${items.length}</span>` : html` <span class="af-num">${items.filter((f) => groupOf(f.ext) === g).length}</span>`}</button>`)}
      <button type="button" class="af-chip ${onlyFav ? 'is-on' : ''}" data-onlyfav aria-pressed="${onlyFav}">${t('w3.c.favorites')}</button>`);
    $$('[data-g]', el).forEach((b) => b.addEventListener('click', () => { group = b.dataset.g; onlyFav = false; paint(); }));
    $('[data-onlyfav]', el).addEventListener('click', () => { onlyFav = !onlyFav; paint(); });
    let rows = items.filter((x) => matches(x, q) && (!isFiles || group === 'all' || groupOf(x.ext) === group) && (!onlyFav || favs.has((isFiles ? 'file:' : 'document:') + x.id)));
    rows = sortItems(rows, sort);
    if (!items.length) {
      listEl.innerHTML = String(html`<div class="wxo-empty">${isFiles ? icon('upload') : typeIcon('document')}<b>${t(isFiles ? 'w3.fl.empty' : 'w3.doc.empty')}</b><p>${t(isFiles ? 'w3.fl.emptyText' : 'w3.doc.emptyText')}</p></div>`);
      return;
    }
    if (!rows.length) { listEl.innerHTML = String(html`<p class="wxo-note">${t('w3.c.nothing')}</p>`); return; }
    const where = (x) => { const p = x.project_id ? pmap.get(x.project_id) : null; return p ? html`<a class="ws-tag" href="#/projects/${p.id}?tab=${kind}">${projectBadge(p, 'ws-pico--xs')}<span>${p.title}</span></a>` : html`<span class="ws-tag ws-tag--muted">${t('w3.c.noProject')}</span>`; };
    listEl.innerHTML = String(html`${rows.slice(0, 500).map((x) => (isFiles
      ? html`<div class="ws-row" data-row="${x.id}"><button type="button" class="ws-row__main" data-open="${x.id}"><span class="ws-row__ico ws-row__ico--file">${thumbs[x.path] ? html`<img src="${thumbs[x.path]}" alt="" loading="lazy" />` : fileBadge(x)}</span>
          <span class="ws-row__txt"><b>${x.name}</b><small>${fmtSize(x.size)} · ${(x.ext || '').toUpperCase()}</small></span></button>
          <span class="ws-row__where ws-hide-s">${where(x)}</span><span class="ws-row__meta" title="${fmtDateTime(x.created_at)}">${fmtRelative(x.created_at)}</span>
          ${starBtn('file', x.id, favs.has('file:' + x.id))}<button type="button" class="wx-icon wx-icon--sm ws-row__more" data-menu="${x.id}" aria-label="${t('w3.c.more')}">${icon('more')}</button></div>`
      : html`<div class="ws-row" data-row="${x.id}"><a class="ws-row__main" href="#/documents/${x.id}"><span class="ws-row__ico">${typeIcon('document')}</span>
          <span class="ws-row__txt"><b>${x.title || t('w3.c.untitled')}</b><small>${t('w3.doc.words', { n: x.word_count || 0 })}</small></span></a>
          <span class="ws-row__where ws-hide-s">${where(x)}</span><span class="ws-row__meta" title="${fmtDateTime(x.updated_at)}">${fmtRelative(x.updated_at)}</span>
          ${starBtn('document', x.id, favs.has('document:' + x.id))}<button type="button" class="wx-icon wx-icon--sm ws-row__more" data-menu="${x.id}" aria-label="${t('w3.c.more')}">${icon('more')}</button></div>`))}
      ${rows.length > 500 ? html`<p class="wxo-note">${t('w3.c.first500')}</p>` : ''}`);
    $$('[data-open]', listEl).forEach((b) => b.addEventListener('click', () => { const f = items.find((x) => x.id === b.dataset.open); if (f) navigate(f.project_id ? `/projects/${f.project_id}?tab=files&open=${f.id}` : `/files?scope=none&open=${f.id}`); }));
    bindStars(listEl, (type, id, on) => { const k = type + ':' + id; if (on) favs.add(k); else favs.delete(k); if (onlyFav) paint(); });
    bindMenus(listEl, (id) => menuFor(items.find((x) => x.id === id)));
  }
  function menuFor(x) {
    if (!x) return null;
    const type = isFiles ? 'file' : 'document'; const key = type + ':' + x.id;
    return [
      { label: t('w3.c.open'), icon: 'arrowR', onClick: () => (isFiles ? navigate(x.project_id ? `/projects/${x.project_id}?tab=files&open=${x.id}` : `/files?scope=none&open=${x.id}`) : navigate('/documents/' + x.id)) },
      { label: t('w3.c.rename'), icon: 'builder', onClick: async () => { const cur = isFiles ? x.name : x.title; const v = await nameDialog(t('w3.c.rename'), cur || '', { max: 200 }); if (!v || v === cur) return; try { if (isFiles) await W.updateFile(x.id, { name: v }); else await W.updateDocument(x.id, { title: v }); load(); } catch (e) { toastError(e); } } },
      ...(isFiles ? [] : [{ label: t('w3.c.duplicate'), icon: 'copy', onClick: async () => { try { await W.duplicateDocument(x.id, t('w3.doc.copySuffix')); toast(t('w3.doc.duplicated'), 'ok', 1500); load(); } catch (e) { toastError(e); } } }]),
      { label: t('w3.c.move'), icon: 'projects', onClick: async () => { const r = await moveDialog({ projectId: x.project_id, folderId: x.folder_id }); if (!r) return; try { const patch = { project_id: r.projectId, folder_id: r.folderId }; if (isFiles) await W.updateFile(x.id, patch); else await W.updateDocument(x.id, patch); toast(t('w3.c.moved'), 'ok', 1500); load(); } catch (e) { toastError(e); } } },
      { label: favs.has(key) ? t('w3.c.unfav') : t('w3.c.fav'), icon: 'wx:star', onClick: async () => { const on = await toggleFav(type, x.id); if (on !== null) { if (on) favs.add(key); else favs.delete(key); paint(); } } },
      'sep',
      { label: t('w3.c.trash'), icon: 'trash', danger: true, onClick: async () => { try { await W.trash(type, x.id); toast(t('w3.c.trashed'), 'ok', 2000); load(); } catch (e) { toastError(e); } } },
    ];
  }
  $('[data-q]', el).addEventListener('input', (e) => { q = e.target.value; paint(); });
  $('[data-sort]', el).addEventListener('change', (e) => { sort = e.target.value; paint(); });
  if (isFiles) bindDropzone($('[data-ex]', el), async (files) => { const rows = await uploadMany(files); if (rows.length) { toast(t('w3.fl.uploaded', { n: rows.length }), 'ok', 2000); load(); } });
  const off = W.onChanged((d) => { if (!d.quiet && d.type === (isFiles ? 'file' : 'document')) load(); });
  load();
  return { reload: load, destroy: () => { alive = false; off(); } };
}
