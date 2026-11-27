// =====================================================================
// AF STUDIO Phase 3 — Проекты (#/projects): the user's own workspace projects.
// Active / Favorites / Archive, search, sorting, grid or list, context menus.
// Studio orders (the former «Мои проекты») live on #/orders and are linked from here.
// =====================================================================
import { t } from '../core/i18n.js';
import { html, icon, fmtRelative, fmtDateTime, confirmDialog, toast, $, $$ } from '../core/ui.js';
import { navigate } from '../core/router.js';
import { supabase } from '../lib/supabase.js';
import { auth } from '../core/auth.js';
import * as W from '../core/ws-api.js';
import { sortItems, matches } from '../core/ws-model.js';
import { getPreferences, savePreferences } from '../core/preferences.js';
import { wxIcon } from '../core/wx-icons.js';
import { projectDialog, projectBadge, starBtn, bindStars, bindMenus, toastError, errorNote, toggleFav } from '../components/ws-ui.js';

const FILTERS = ['active', 'favorites', 'archived'];
const SORTS = ['updated', 'created', 'name'];
const PREF = 'af.ws.projects';
const prefs = () => { try { return JSON.parse(localStorage.getItem(PREF) || '{}'); } catch (_) { return {}; } };
const setPref = (p) => { try { localStorage.setItem(PREF, JSON.stringify({ ...prefs(), ...p })); } catch (_) { /* private mode */ } };

export async function render(el, { query = {} } = {}) {
  let filter = FILTERS.includes(query.filter) ? query.filter : 'active';
  let sort = SORTS.includes(prefs().sort) ? prefs().sort : 'updated';
  let view = getPreferences().workspace.projects_view === 'list' ? 'list' : 'grid';
  let q = '';
  el.innerHTML = String(html`
    <header class="af-page-head wx-page-head"><div><h2>${t('w3.pr.title')}</h2><p>${t('w3.pr.sub')}</p></div>
      <div class="af-row"><a class="wx-btn" href="#/orders" data-orders hidden>${icon('portfolio')}<span>${t('w3.pr.orders')}</span></a>
        <button type="button" class="wx-btn wx-btn--primary" data-new>${icon('plus')}<span>${t('w3.c.newProject')}</span></button></div></header>
    <div class="wx-toolbar ws-toolbar">
      <div class="af-chips" data-filters></div>
      <div class="ws-toolbar__right">
        <label class="wx-filter">${icon('search')}<input type="search" data-q placeholder="${t('w3.pr.filter')}" aria-label="${t('w3.c.search')}" /></label>
        <select class="ws-select" data-sort aria-label="${t('w3.c.sort')}">${SORTS.map((s) => html`<option value="${s}" ${s === sort ? 'selected' : ''}>${t('w3.sort.' + s)}</option>`)}</select>
        <div class="af-seg" role="group" aria-label="${t('wx.ov.view')}">
          <button type="button" data-view="grid" aria-label="${t('w3.c.grid')}" title="${t('w3.c.grid')}">${wxIcon('grid')}</button>
          <button type="button" data-view="list" aria-label="${t('w3.c.list')}" title="${t('w3.c.list')}">${wxIcon('list')}</button></div>
      </div>
    </div>
    <div data-list><div class="ws-pgrid">${Array.from({ length: 6 }, () => html`<div class="af-skel ws-skel-card"></div>`)}</div></div>`);

  let projects = []; let favs = new Set(); let covers = {}; let counts = {};
  async function load() {
    try {
      const snap = await W.snapshot({ projects: true, documents: true, files: true, tasks: true });
      if (!snap.projects) throw new Error('load');
      projects = snap.projects; favs = await W.favorites();
      counts = {};
      const c = (id) => (counts[id] = counts[id] || { docs: 0, files: 0, open: 0, done: 0 });
      (snap.documents || []).forEach((d) => d.project_id && c(d.project_id).docs++);
      (snap.files || []).forEach((f) => f.project_id && c(f.project_id).files++);
      (snap.tasks || []).forEach((x) => { if (x.project_id) { if (x.status === 'done') c(x.project_id).done++; else c(x.project_id).open++; } });
      covers = await W.coverUrls(projects).catch(() => ({}));
    } catch (e) { if (el.isConnected) $('[data-list]', el).innerHTML = String(errorNote(e)); return; }
    if (!el.isConnected) return;
    paint();
  }

  function paint() {
    const n = { active: projects.filter((p) => p.status === 'active').length, favorites: projects.filter((p) => favs.has('project:' + p.id)).length, archived: projects.filter((p) => p.status === 'archived').length };
    $('[data-filters]', el).innerHTML = String(html`${FILTERS.map((f) => html`<button type="button" class="af-chip ${f === filter ? 'is-on' : ''}" data-f="${f}" aria-pressed="${f === filter}">${t('w3.pr.f.' + f)} <span class="af-num">${n[f]}</span></button>`)}`);
    $$('[data-f]', el).forEach((b) => b.addEventListener('click', () => { filter = b.dataset.f; history.replaceState(null, '', '#/projects' + (filter === 'active' ? '' : '?filter=' + filter)); paint(); }));
    $$('[data-view]', el).forEach((b) => { const on = b.dataset.view === view; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); });

    let list = projects.filter((p) => (filter === 'archived' ? p.status === 'archived' : filter === 'favorites' ? favs.has('project:' + p.id) : p.status === 'active'));
    list = sortItems(list.filter((p) => matches(p, q)), sort);
    const box = $('[data-list]', el);
    if (!projects.length) {
      box.innerHTML = String(html`<div class="ws-start">
        <span class="ws-start__ico">${icon('projects')}</span>
        <h3>${t('w3.pr.emptyTitle')}</h3><p>${t('w3.pr.emptyText')}</p>
        <ul class="ws-start__list"><li>${t('w3.pr.emptyL1')}</li><li>${t('w3.pr.emptyL2')}</li><li>${t('w3.pr.emptyL3')}</li></ul>
        <button type="button" class="wx-btn wx-btn--primary" data-new2>${icon('plus')}<span>${t('w3.c.newProject')}</span></button></div>`);
      $('[data-new2]', box).addEventListener('click', create);
      return;
    }
    if (!list.length) { box.innerHTML = String(html`<p class="wxo-note">${q ? t('w3.c.nothing') : t('w3.pr.emptyFilter.' + filter)}</p>`); return; }
    const meta = (p) => { const c = counts[p.id] || { docs: 0, files: 0, open: 0 }; return [t('w3.pr.nDocs', { n: c.docs }), t('w3.pr.nFiles', { n: c.files }), t('w3.pr.nTasks', { n: c.open })].join(' · '); };
    box.innerHTML = view === 'grid'
      ? String(html`<div class="ws-pgrid">${list.map((p) => html`<article class="ws-pcard ${p.status === 'archived' ? 'is-archived' : ''}" data-row="${p.id}">
          <a class="ws-pcard__link" href="#/projects/${p.id}">
            <span class="ws-pcard__cover ws-c--${p.color}">${covers[p.cover_path] ? html`<img src="${covers[p.cover_path]}" alt="" loading="lazy" />` : projectBadge(p, 'ws-pico--lg')}</span>
            <span class="ws-pcard__body"><b>${p.title}</b>${p.description ? html`<span class="ws-pcard__desc">${p.description}</span>` : ''}
              <small>${meta(p)}</small><time title="${fmtDateTime(p.updated_at)}">${t('w3.c.updatedWhen', { when: fmtRelative(p.updated_at) })}</time></span>
          </a>
          <div class="ws-pcard__tools">${starBtn('project', p.id, favs.has('project:' + p.id))}<button type="button" class="wx-icon wx-icon--sm" data-menu="${p.id}" aria-label="${t('w3.c.more')}">${icon('more')}</button></div>
        </article>`)}</div>`)
      : String(html`<div class="ws-list">${list.map((p) => html`<div class="ws-row ${p.status === 'archived' ? 'is-archived' : ''}" data-row="${p.id}">
          <a class="ws-row__main" href="#/projects/${p.id}">${projectBadge(p)}<span class="ws-row__txt"><b>${p.title}</b><small>${p.description || meta(p)}</small></span></a>
          <span class="ws-row__meta ws-hide-s">${meta(p)}</span>
          <span class="ws-row__meta" title="${fmtDateTime(p.updated_at)}">${fmtRelative(p.updated_at)}</span>
          ${starBtn('project', p.id, favs.has('project:' + p.id))}
          <button type="button" class="wx-icon wx-icon--sm ws-row__more" data-menu="${p.id}" aria-label="${t('w3.c.more')}">${icon('more')}</button></div>`)}</div>`);
    bindStars(box, (type, id, on) => { if (on) favs.add('project:' + id); else favs.delete('project:' + id); if (filter === 'favorites') paint(); else paintCounts(); });
    bindMenus(box, (id) => menuFor(projects.find((x) => x.id === id)));
  }
  const paintCounts = () => { const b = $('[data-f="favorites"] .af-num', el); if (b) b.textContent = String(projects.filter((p) => favs.has('project:' + p.id)).length); };

  function menuFor(p) {
    if (!p) return null;
    const fav = favs.has('project:' + p.id);
    return [
      { label: t('w3.c.open'), icon: 'arrowR', onClick: () => navigate('/projects/' + p.id) },
      { label: t('w3.pr.edit'), icon: 'builder', onClick: () => edit(p) },
      { label: fav ? t('w3.c.unfav') : t('w3.c.fav'), icon: 'wx:star', onClick: async () => { const on = await toggleFav('project', p.id); if (on !== null) { if (on) favs.add('project:' + p.id); else favs.delete('project:' + p.id); paint(); } } },
      { label: p.status === 'archived' ? t('w3.c.unarchive') : t('w3.c.archive'), icon: 'layers', onClick: () => archive(p) },
      'sep',
      { label: t('w3.pr.delete'), icon: 'trash', danger: true, onClick: () => remove(p) },
    ];
  }
  async function create() { const row = await projectDialog(); if (row) navigate('/projects/' + row.id); }
  async function edit(p) { const row = await projectDialog(p); if (row) { Object.assign(p, row); covers = await W.coverUrls(projects).catch(() => covers); paint(); } }
  async function archive(p) {
    try { const row = await W.archiveProject(p.id, p.status !== 'archived'); Object.assign(p, row); toast(t(row.status === 'archived' ? 'w3.pr.archived' : 'w3.pr.unarchived'), 'ok', 1800); paint(); } catch (e) { toastError(e); }
  }
  async function remove(p) {
    if (!(await confirmDialog(t('w3.pr.delete'), t('w3.pr.deleteText', { name: p.title }), { danger: true, okLabel: t('w3.c.trash') }))) return;
    try { await W.trash('project', p.id); projects = projects.filter((x) => x.id !== p.id); toast(t('w3.c.trashed'), 'ok', 2500); paint(); } catch (e) { toastError(e); }
  }

  $('[data-new]', el).addEventListener('click', create);
  $('[data-q]', el).addEventListener('input', (e) => { q = e.target.value; paint(); });
  $('[data-sort]', el).addEventListener('change', (e) => { sort = e.target.value; setPref({ sort }); paint(); });
  $$('[data-view]', el).forEach((b) => b.addEventListener('click', async () => {
    if (b.dataset.view === view) return; view = b.dataset.view; paint();
    try { await savePreferences('workspace', { projects_view: view }); } catch (_) { /* kept for this visit */ }
  }));
  // a link to studio orders only for accounts that have them
  supabase.from('projects').select('id', { count: 'exact', head: true }).eq('client_id', auth.user.id)
    .then(({ count }) => { const a = $('[data-orders]', el); if (a && count) a.hidden = false; }, () => {});
  if (query.new === '1') { history.replaceState(null, '', '#/projects'); setTimeout(create, 50); }
  await load();
  return W.onChanged((d) => { if (d.type === 'project' && !d.quiet && el.isConnected) load(); });
}
