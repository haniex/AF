// =====================================================================
// AF STUDIO Phase 3 — Задачи (#/tasks) and the Tasks tab of a project.
// Views: list (grouped by status), Kanban board (drag & drop between statuses and inside a column),
// month calendar by due date. Filters: project, priority, favorites, search. Everything is saved in Supabase.
// Quick to-dos of the 2A version (stored on this device) can be moved into the new tasks once.
// =====================================================================
import { t } from '../core/i18n.js';
import { html, icon, fmtDate, toast, confirmDialog, skeleton, $, $$ } from '../core/ui.js';
import { auth } from '../core/auth.js';
import * as W from '../core/ws-api.js';
import { TASK_STATUSES, TASK_PRIORITIES, sortItems, matches, dueState, between, monthGrid, isoDate, localDay } from '../core/ws-model.js';
import { getTasks as localTasks, clearDoneTasks, removeTask as removeLocal } from '../core/local-store.js';
import { wxIcon } from '../core/wx-icons.js';
import { taskDialog, statusPill, priorityPill, projectBadge, starBtn, bindStars, bindMenus, toastError, errorNote, toggleFav } from '../components/ws-ui.js';

const VIEWS = ['list', 'board', 'calendar'];
const PREF = 'af.ws.tasks';
const prefs = () => { try { return JSON.parse(localStorage.getItem(PREF) || '{}'); } catch (_) { return {}; } };
const setPref = (p) => { try { localStorage.setItem(PREF, JSON.stringify({ ...prefs(), ...p })); } catch (_) { /* private mode */ } };

export async function render(el, { query = {} } = {}) {
  el.innerHTML = String(html`<header class="af-page-head wx-page-head"><div><h2>${t('w3.tk.title')}</h2><p>${t('w3.tk.sub')}</p></div></header><div data-tasks></div>`);
  const m = mountTasks($('[data-tasks]', el), { projectId: undefined, openId: query.open || null, project: query.project || '' });
  return () => m.destroy();
}

/**
 * @param {HTMLElement} el
 * @param {{projectId?: string|undefined, openId?: string|null, project?: string}} o
 *   projectId: undefined = all tasks (with a project filter); a string = tasks of that project only.
 */
export function mountTasks(el, o = {}) {
  const fixed = o.projectId !== undefined;
  let view = VIEWS.includes(prefs().view) ? prefs().view : 'list';
  let fProject = fixed ? o.projectId : (o.project || ''); let fPriority = ''; let onlyFav = false; let q = ''; let showDone = !!prefs().showDone;
  let tasks = []; let projects = []; let favs = new Set(); let alive = true;
  let month = (() => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() }; })();

  el.innerHTML = String(html`<div class="ws-tasks">
    <div class="wx-toolbar ws-toolbar">
      <div class="af-seg" role="group" aria-label="${t('w3.tk.view')}">${VIEWS.map((v) => html`<button type="button" data-view="${v}">${t('w3.tk.v.' + v)}</button>`)}</div>
      <div class="ws-toolbar__right">
        <label class="wx-filter">${icon('search')}<input type="search" data-q placeholder="${t('w3.tk.filter')}" aria-label="${t('w3.c.search')}" /></label>
        ${fixed ? '' : html`<select class="ws-select" data-fp aria-label="${t('w3.c.project')}"></select>`}
        <select class="ws-select" data-fpr aria-label="${t('w3.tk.priority')}"><option value="">${t('w3.tk.anyPriority')}</option>${TASK_PRIORITIES.map((p) => html`<option value="${p}">${t('w3.tk.pr.' + p)}</option>`)}</select>
        <button type="button" class="af-chip" data-favs aria-pressed="false">${wxIcon('star')}<span>${t('w3.tk.onlyFav')}</span></button>
        <button type="button" class="wx-btn wx-btn--primary" data-new>${icon('plus')}<span>${t('w3.c.newTask')}</span></button>
      </div>
    </div>
    <div data-legacy></div>
    <form class="ws-quick" data-quick><span>${icon('plus')}</span><input type="text" maxlength="300" placeholder="${t('w3.tk.quickPh')}" aria-label="${t('w3.tk.quickPh')}" /><kbd class="wx-kbd">Enter</kbd></form>
    <div data-body>${skeleton(4, 'af-skel-row')}</div>
  </div>`);
  const bodyEl = $('[data-body]', el);

  async function load() {
    try {
      const [tk, pr, fv] = await Promise.all([W.listTasks(fixed ? { projectId: o.projectId } : {}), W.listProjects(), W.favorites()]);
      tasks = tk; projects = pr; favs = fv;
    } catch (e) { if (alive) bodyEl.innerHTML = String(errorNote(e)); return; }
    if (!alive) return;
    paintFilters(); paint(); paintLegacy();
    if (o.openId) { const id = o.openId; o.openId = null; const x = tasks.find((k) => k.id === id) || await W.getTask(id).catch(() => null); if (x && !x.deleted_at) edit(x); }
  }
  const pmap = () => new Map(projects.map((p) => [p.id, p]));

  function paintFilters() {
    $$('[data-view]', el).forEach((b) => { const on = b.dataset.view === view; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); });
    const fp = $('[data-fp]', el);
    if (fp) fp.innerHTML = String(html`<option value="">${t('w3.c.allProjects')}</option><option value="none" ${fProject === 'none' ? 'selected' : ''}>${t('w3.c.noProject')}</option>${projects.filter((p) => p.status === 'active' || p.id === fProject).map((p) => html`<option value="${p.id}" ${p.id === fProject ? 'selected' : ''}>${p.title}</option>`)}`);
    const fb = $('[data-favs]', el); fb.classList.toggle('is-on', onlyFav); fb.setAttribute('aria-pressed', String(onlyFav));
  }
  function filtered() {
    const known = new Set(projects.map((p) => p.id)); // tasks of a project in the trash are hidden with it
    return tasks.filter((x) => (!x.project_id || known.has(x.project_id))
      && (fixed || !fProject || (fProject === 'none' ? !x.project_id : x.project_id === fProject))
      && (!fPriority || x.priority === fPriority) && (!onlyFav || favs.has('task:' + x.id)) && matches(x, q));
  }

  // ------------------------------------------------ rows / cards
  const pm = () => pmap();
  function meta(x, map) {
    const p = !fixed && x.project_id ? map.get(x.project_id) : null; const ds = dueState(x);
    return html`${p ? html`<a class="ws-tag" href="#/projects/${p.id}?tab=tasks">${projectBadge(p, 'ws-pico--xs')}<span>${p.title}</span></a>` : ''}
      ${x.due_date ? html`<time class="ws-due ws-due--${ds || 'none'}" datetime="${x.due_date}">${ds === 'overdue' ? t('w3.tk.overdue') + ' · ' : ''}${fmtDate(localDay(x.due_date), { day: 'numeric', month: 'short' })}</time>` : ''}
      ${x.document_id ? html`<a class="ws-tag" href="#/documents/${x.document_id}" title="${t('w3.tk.document')}">${wxIcon('doc')}</a>` : ''}`;
  }
  function row(x, map) {
    return html`<div class="ws-trow ${x.status === 'done' ? 'is-done' : ''}" data-row="${x.id}" data-task="${x.id}">
      <label class="ws-trow__check" title="${t(x.status === 'done' ? 'w3.tk.reopen' : 'w3.tk.complete')}"><input type="checkbox" data-done="${x.id}" ${x.status === 'done' ? 'checked' : ''} aria-label="${t(x.status === 'done' ? 'w3.tk.reopen' : 'w3.tk.complete')}" /></label>
      ${priorityPill(x.priority)}
      <button type="button" class="ws-trow__title" data-edit="${x.id}"><span>${x.title}</span>${x.description ? html`<small>${x.description.slice(0, 140)}</small>` : ''}</button>
      <span class="ws-trow__meta">${meta(x, map)}</span>
      ${starBtn('task', x.id, favs.has('task:' + x.id))}
      <button type="button" class="wx-icon wx-icon--sm" data-menu="${x.id}" aria-label="${t('w3.c.more')}">${icon('more')}</button></div>`;
  }
  function card(x, map) {
    return html`<article class="ws-card ${x.status === 'done' ? 'is-done' : ''}" data-row="${x.id}" data-card="${x.id}" draggable="true" tabindex="0">
      <button type="button" class="ws-card__title" data-edit="${x.id}">${x.title}</button>
      ${x.description ? html`<p class="ws-card__desc">${x.description.slice(0, 140)}</p>` : ''}
      <div class="ws-card__meta">${priorityPill(x.priority)}${meta(x, map)}</div>
      <div class="ws-card__tools">${starBtn('task', x.id, favs.has('task:' + x.id))}<button type="button" class="wx-icon wx-icon--sm" data-menu="${x.id}" aria-label="${t('w3.c.more')}">${icon('more')}</button></div>
    </article>`;
  }

  function paint() {
    if (!alive) return;
    paintFilters();
    const list = filtered(); const map = pm();
    $('[data-quick]', el).hidden = view === 'calendar';
    if (!tasks.length) {
      bodyEl.innerHTML = String(html`<div class="wxo-empty">${wxIcon('tasks')}<b>${t('w3.tk.emptyTitle')}</b><p>${t('w3.tk.emptyText')}</p><button type="button" class="wx-btn wx-btn--primary" data-new2>${icon('plus')}<span>${t('w3.c.newTask')}</span></button></div>`);
      $('[data-new2]', bodyEl).addEventListener('click', () => create());
      return;
    }
    if (view === 'list') {
      const groups = TASK_STATUSES.filter((s) => s !== 'done' || showDone).map((s) => ({ s, rows: sortItems(list.filter((x) => x.status === s), s === 'done' ? 'updated' : 'priority') }));
      const doneN = list.filter((x) => x.status === 'done').length;
      bodyEl.innerHTML = String(html`${groups.map(({ s, rows }) => html`<section class="ws-tgroup" data-drop-status="${s}">
          <header><span class="ws-st ws-st--${s}"><i></i>${t('w3.tk.st.' + s)}</span><em class="af-num">${rows.length}</em><button type="button" class="wx-icon wx-icon--sm" data-add="${s}" aria-label="${t('w3.c.newTask')}" title="${t('w3.c.newTask')}">${icon('plus')}</button></header>
          ${rows.length ? html`${rows.map((x) => row(x, map))}` : html`<p class="ws-tgroup__empty">${t('w3.tk.noneInStatus')}</p>`}</section>`)}
        <button type="button" class="af-link ws-tdone" data-toggle-done>${t(showDone ? 'w3.tk.hideDone' : 'w3.tk.showDone', { n: doneN })}</button>`);
      $('[data-toggle-done]', bodyEl).addEventListener('click', () => { showDone = !showDone; setPref({ showDone }); paint(); });
    } else if (view === 'board') {
      bodyEl.innerHTML = String(html`<div class="ws-board">${TASK_STATUSES.map((s) => { const rows = sortItems(list.filter((x) => x.status === s), 'manual'); return html`<section class="ws-col" data-col="${s}" aria-label="${t('w3.tk.st.' + s)}">
        <header><span class="ws-st ws-st--${s}"><i></i>${t('w3.tk.st.' + s)}</span><em class="af-num">${rows.length}</em><button type="button" class="wx-icon wx-icon--sm" data-add="${s}" aria-label="${t('w3.c.newTask')}">${icon('plus')}</button></header>
        <div class="ws-col__list" data-col-list="${s}">${rows.map((x) => card(x, map))}</div></section>`; })}</div>`);
      bindBoard();
    } else paintCalendar(list, map);
    $$('[data-done]', bodyEl).forEach((c) => c.addEventListener('change', () => setStatus(c.dataset.done, c.checked ? 'done' : 'todo')));
    $$('[data-edit]', bodyEl).forEach((b) => b.addEventListener('click', () => { const x = tasks.find((k) => k.id === b.dataset.edit); if (x) edit(x); }));
    $$('[data-add]', bodyEl).forEach((b) => b.addEventListener('click', () => create({ status: b.dataset.add })));
    bindStars(bodyEl, (type, id, on) => { if (on) favs.add('task:' + id); else favs.delete('task:' + id); if (onlyFav) paint(); });
    bindMenus(bodyEl, (id) => menuFor(tasks.find((x) => x.id === id)));
    $$('[data-card]', bodyEl).forEach((c) => c.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target === c) { const x = tasks.find((k) => k.id === c.dataset.card); if (x) edit(x); } }));
  }

  // ------------------------------------------------ board drag & drop
  function bindBoard() {
    let dragId = null;
    $$('[data-card]', bodyEl).forEach((c) => {
      c.addEventListener('dragstart', (e) => { dragId = c.dataset.card; e.dataTransfer.setData('text/x-task', dragId); e.dataTransfer.effectAllowed = 'move'; c.classList.add('is-drag'); });
      c.addEventListener('dragend', () => { c.classList.remove('is-drag'); $$('.is-target', bodyEl).forEach((x) => x.classList.remove('is-target')); if (dragId) { dragId = null; paint(); } });
    });
    $$('[data-col-list]', bodyEl).forEach((listEl) => {
      listEl.addEventListener('dragover', (e) => {
        if (!dragId) return; e.preventDefault(); listEl.closest('.ws-col').classList.add('is-target');
        const after = [...listEl.querySelectorAll('[data-card]:not(.is-drag)')].find((n) => e.clientY < n.getBoundingClientRect().top + n.offsetHeight / 2);
        const dragged = bodyEl.querySelector(`[data-card="${dragId}"]`);
        if (dragged) { if (after) listEl.insertBefore(dragged, after); else listEl.appendChild(dragged); }
      });
      listEl.addEventListener('dragleave', (e) => { if (!listEl.contains(e.relatedTarget)) listEl.closest('.ws-col').classList.remove('is-target'); });
      listEl.addEventListener('drop', async (e) => {
        e.preventDefault(); listEl.closest('.ws-col').classList.remove('is-target');
        const id = dragId; dragId = null; if (!id) return;
        const status = listEl.dataset.colList;
        const ids = [...listEl.querySelectorAll('[data-card]')].map((n) => n.dataset.card);
        const i = ids.indexOf(id);
        const val = (k) => tasks.find((x) => x.id === k)?.sort;
        const sort = between(i > 0 ? val(ids[i - 1]) : null, i < ids.length - 1 ? val(ids[i + 1]) : null);
        const x = tasks.find((k) => k.id === id); if (!x) return;
        const prev = { status: x.status, sort: x.sort };
        Object.assign(x, { status, sort });
        paint();
        try { Object.assign(x, await W.updateTask(id, { status, sort })); if (status === 'done' && prev.status !== 'done') toast(t('w3.tk.doneToast'), 'ok', 1400); }
        catch (err) { Object.assign(x, prev); paint(); toastError(err); }
      });
    });
  }

  // ------------------------------------------------ calendar
  function paintCalendar(list, map) {
    const grid = monthGrid(month.y, month.m); const today = isoDate(new Date());
    const by = {}; list.filter((x) => x.due_date).forEach((x) => { (by[x.due_date] = by[x.due_date] || []).push(x); });
    const noDue = list.filter((x) => !x.due_date && x.status !== 'done').length;
    const title = new Date(month.y, month.m, 1).toLocaleDateString(document.documentElement.lang === 'en' ? 'en-GB' : 'ru-RU', { month: 'long', year: 'numeric' });
    const wd = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(document.documentElement.lang === 'en' ? 'en-GB' : 'ru-RU', { weekday: 'short' }));
    bodyEl.innerHTML = String(html`<div class="ws-cal">
      <header class="ws-cal__head"><div class="af-row"><button type="button" class="wx-icon" data-mon="-1" aria-label="${t('w3.tk.prevMonth')}">${icon('arrowL')}</button>
        <h3>${title}</h3><button type="button" class="wx-icon" data-mon="1" aria-label="${t('w3.tk.nextMonth')}">${icon('arrowR')}</button>
        <button type="button" class="wx-btn" data-mon="0">${t('w3.tk.today')}</button></div>
        ${noDue ? html`<p class="wxo-note wxo-note--small">${t('w3.tk.noDueN', { n: noDue })}</p>` : ''}</header>
      <div class="ws-cal__grid" role="grid">${wd.map((d) => html`<span class="ws-cal__wd" role="columnheader">${d}</span>`)}
        ${grid.map((c) => html`<div class="ws-cal__day ${c.inMonth ? '' : 'is-out'} ${c.iso === today ? 'is-today' : ''}" role="gridcell" data-day="${c.iso}">
          <button type="button" class="ws-cal__n" data-new-day="${c.iso}" aria-label="${t('w3.tk.newOn', { date: fmtDate(localDay(c.iso)) })}">${c.day}</button>
          ${(by[c.iso] || []).slice(0, 4).map((x) => html`<button type="button" class="ws-cal__t ws-pri-b--${x.priority} ${x.status === 'done' ? 'is-done' : ''}" data-edit="${x.id}" title="${x.title}">${x.title}</button>`)}
          ${(by[c.iso] || []).length > 4 ? html`<small>${t('w3.tk.moreN', { n: by[c.iso].length - 4 })}</small>` : ''}</div>`)}</div></div>`);
    $$('[data-mon]', bodyEl).forEach((b) => b.addEventListener('click', () => {
      const d = +b.dataset.mon; if (!d) { const n = new Date(); month = { y: n.getFullYear(), m: n.getMonth() }; } else { const n = new Date(month.y, month.m + d, 1); month = { y: n.getFullYear(), m: n.getMonth() }; }
      paint();
    }));
    $$('[data-new-day]', bodyEl).forEach((b) => b.addEventListener('click', () => create({ due_date: b.dataset.newDay })));
  }

  // ------------------------------------------------ actions
  function menuFor(x) {
    if (!x) return null;
    const fav = favs.has('task:' + x.id);
    return [
      { label: t('w3.c.edit'), icon: 'builder', onClick: () => edit(x) },
      ...TASK_STATUSES.filter((s) => s !== x.status).map((s) => ({ label: t('w3.tk.moveTo', { status: t('w3.tk.st.' + s) }), icon: s === 'done' ? 'check' : 'arrowR', onClick: () => setStatus(x.id, s) })),
      { label: fav ? t('w3.c.unfav') : t('w3.c.fav'), icon: 'wx:star', onClick: async () => { const on = await toggleFav('task', x.id); if (on !== null) { if (on) favs.add('task:' + x.id); else favs.delete('task:' + x.id); paint(); } } },
      'sep',
      { label: t('w3.c.trash'), icon: 'trash', danger: true, onClick: async () => { try { await W.trash('task', x.id); tasks = tasks.filter((k) => k.id !== x.id); toast(t('w3.c.trashed'), 'ok', 2000); paint(); } catch (e) { toastError(e); } } },
    ];
  }
  async function setStatus(id, status) {
    const x = tasks.find((k) => k.id === id); if (!x) return;
    const prev = x.status; x.status = status; paint();
    try { Object.assign(x, await W.updateTask(id, { status })); if (status === 'done') toast(t('w3.tk.doneToast'), 'ok', 1400); }
    catch (e) { x.status = prev; paint(); toastError(e); }
  }
  const defaults = (extra = {}) => ({ project_id: fixed ? o.projectId : (fProject && fProject !== 'none' ? fProject : ''), ...extra });
  async function create(extra = {}) {
    const r = await taskDialog(null, defaults(extra));
    if (r && !r.deleted) { tasks.push(r); toast(t('w3.tk.created'), 'ok', 1400); paint(); }
  }
  async function edit(x) {
    const r = await taskDialog(x);
    if (!r) return;
    if (r.deleted) tasks = tasks.filter((k) => k.id !== x.id); else Object.assign(x, r);
    if (!fixed || !r.project_id || r.project_id === o.projectId) paint(); else { tasks = tasks.filter((k) => k.id !== x.id); paint(); }
  }

  // ------------------------------------------------ device to-dos of version 2A → tasks
  function paintLegacy() {
    const box = $('[data-legacy]', el); if (!box || fixed || !auth.user) return;
    const local = localTasks(auth.user.id);
    if (!local.length) { box.innerHTML = ''; return; }
    box.innerHTML = String(html`<div class="ws-banner">${icon('refresh')}<span>${t('w3.tk.legacy', { n: local.length })}</span>
      <button type="button" class="wx-btn" data-import>${t('w3.tk.legacyImport')}</button><button type="button" class="af-link" data-legacy-no>${t('w3.tk.legacyDismiss')}</button></div>`);
    $('[data-import]', box).addEventListener('click', async (e) => {
      e.currentTarget.disabled = true; let n = 0;
      for (const x of local) {
        try { tasks.push(await W.createTask({ title: x.text, status: x.done ? 'done' : 'todo' })); removeLocal(auth.user.id, x.id); n++; } catch (err) { toastError(err); break; }
      }
      toast(t('w3.tk.legacyDone', { n }), 'ok', 2500); paintLegacy(); paint();
    });
    $('[data-legacy-no]', box).addEventListener('click', async () => {
      if (!(await confirmDialog(t('w3.tk.legacyDismiss'), t('w3.tk.legacyDismissText'), { danger: true, okLabel: t('common.delete') }))) return;
      local.forEach((x) => removeLocal(auth.user.id, x.id)); clearDoneTasks(auth.user.id); paintLegacy();
    });
  }

  // ------------------------------------------------ toolbar
  $$('[data-view]', el).forEach((b) => b.addEventListener('click', () => { view = b.dataset.view; setPref({ view }); paint(); }));
  $('[data-q]', el).addEventListener('input', (e) => { q = e.target.value; paint(); });
  $('[data-fp]', el)?.addEventListener('change', (e) => { fProject = e.target.value; paint(); });
  $('[data-fpr]', el).addEventListener('change', (e) => { fPriority = e.target.value; paint(); });
  $('[data-favs]', el).addEventListener('click', () => { onlyFav = !onlyFav; paint(); });
  $('[data-new]', el).addEventListener('click', () => create());
  $('[data-quick]', el).addEventListener('submit', async (e) => {
    e.preventDefault(); const inp = $('input', e.currentTarget); const title = inp.value.trim(); if (!title) return;
    inp.disabled = true;
    try {
      const d = defaults();
      const r = await W.createTask({ title, project_id: d.project_id || null });
      tasks.push(r); inp.value = ''; paint();
    } catch (err) { toastError(err); }
    inp.disabled = false; inp.focus();
  });
  const off = W.onChanged((d) => { if (d.type === 'task' && !d.quiet) load(); });
  load();
  return { reload: load, destroy: () => { alive = false; off(); } };
}
