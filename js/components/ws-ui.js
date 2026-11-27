// =====================================================================
// AF STUDIO Phase 3 — shared UI of the workspace: context menus, favorite stars, entity icons,
// project / task forms, the «move to…» picker and the upload queue with progress.
// Built on the Phase 2 design system (wx-*, af-* classes and css/ws3.css); no new visual style.
// =====================================================================
import { t } from '../core/i18n.js';
import { html, raw, icon, esc, modal, toast, fmtSize, $, $$ } from '../core/ui.js';
import { wxIcon } from '../core/wx-icons.js';
import * as W from '../core/ws-api.js';
import { COLORS, PROJECT_ICONS, TASK_STATUSES, TASK_PRIORITIES, groupOf, folderTree, extOf } from '../core/ws-model.js';

export const ico = (n) => (String(n).startsWith('wx:') ? wxIcon(n.slice(3)) : icon(n));
const TYPE_ICON = { project: 'projects', document: 'wx:doc', folder: 'files', file: 'files', task: 'wx:tasks' };
export const typeIcon = (type) => ico(TYPE_ICON[type] || 'files');
export const folderIcon = () => raw('<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 7.5a2 2 0 0 1 2-2h3.6l2 2h7.4a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/></svg>');

/** Small square with the project icon in the project colour. */
export const projectBadge = (p, size = '') => html`<span class="ws-pico ws-c--${COLORS.includes(p?.color) ? p.color : 'gray'} ${size}" aria-hidden="true">${ico(PROJECT_ICONS.includes(p?.icon) ? p.icon : 'projects')}</span>`;
/** File type label («PDF», «XLSX») tinted by group. */
export const fileBadge = (f) => html`<span class="ws-fico ws-fg--${groupOf(f.ext)}" aria-hidden="true">${(f.ext || extOf(f.name) || '?').slice(0, 4).toUpperCase()}</span>`;
export const statusPill = (s) => html`<span class="ws-st ws-st--${s}"><i></i>${t('w3.tk.st.' + s)}</span>`;
export const priorityPill = (p) => html`<span class="ws-pri ws-pri--${p}" title="${t('w3.tk.priority')}: ${t('w3.tk.pr.' + p)}">${raw(PRI_SVG[p] || '')}<span>${t('w3.tk.pr.' + p)}</span></span>`;
const PRI_SVG = {
  low: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect x="2" y="10" width="3" height="4" rx="1" fill="currentColor"/><rect x="6.5" y="6" width="3" height="8" rx="1" fill="currentColor" opacity=".25"/><rect x="11" y="2" width="3" height="12" rx="1" fill="currentColor" opacity=".25"/></svg>',
  medium: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect x="2" y="10" width="3" height="4" rx="1" fill="currentColor"/><rect x="6.5" y="6" width="3" height="8" rx="1" fill="currentColor"/><rect x="11" y="2" width="3" height="12" rx="1" fill="currentColor" opacity=".25"/></svg>',
  high: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect x="2" y="10" width="3" height="4" rx="1" fill="currentColor"/><rect x="6.5" y="6" width="3" height="8" rx="1" fill="currentColor"/><rect x="11" y="2" width="3" height="12" rx="1" fill="currentColor"/></svg>',
  urgent: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect x="1.5" y="1.5" width="13" height="13" rx="3" fill="currentColor"/><path d="M8 4.5v4.2M8 11.2v.3" stroke="var(--bg)" stroke-width="1.8" stroke-linecap="round"/></svg>',
};

export function errorNote(e) {
  if (e?.code === 'not_installed') return html`<div class="wxo-empty">${icon('lock')}<b>${t('w3.c.notInstalledTitle')}</b><p>${t('w3.c.notInstalled')}</p></div>`;
  return html`<div class="wxo-empty">${icon('refresh')}<b>${t('w3.c.loadError')}</b><p>${t(e?.i18n || 'errors.generic')}</p><button type="button" class="wx-btn" data-reload>${t('common.retry')}</button></div>`;
}
export const toastError = (e) => toast(e?.code === 'generic' && e?.detail ? t('w3.err.genericDetail', { detail: e.detail }) : t(e?.i18n || 'errors.generic', { mb: e?.mb }), 'err', 7000);

// ---------------------------------------------------------------- context menu
let openMenu = null;
export function closeMenu() { if (openMenu) { openMenu.cleanup(); openMenu = null; } }
/**
 * Shows a menu next to an element (or at the pointer for right click).
 * items: [{ label, icon, onClick, danger, disabled }] or 'sep'.
 */
export function contextMenu(anchor, items, { x = null, y = null } = {}) {
  closeMenu();
  const menu = document.createElement('div');
  menu.className = 'ws-ctx wx-menu'; menu.setAttribute('role', 'menu');
  menu.innerHTML = String(html`${items.filter(Boolean).map((it, i) => (it === 'sep' ? html`<div class="wx-menu__sep"></div>`
    : html`<button type="button" role="menuitem" data-i="${i}" class="${it.danger ? 'is-danger' : ''}" ${it.disabled ? 'disabled' : ''}>${it.icon ? ico(it.icon) : ''}<span><b>${it.label}</b></span></button>`))}`);
  document.body.appendChild(menu);
  const r = anchor?.getBoundingClientRect?.() || { left: x, right: x, top: y, bottom: y };
  const mw = menu.offsetWidth; const mh = menu.offsetHeight;
  let left = x ?? (r.right - mw); let top = y ?? (r.bottom + 4);
  left = Math.max(8, Math.min(left, window.innerWidth - mw - 8));
  if (top + mh > window.innerHeight - 8) top = Math.max(8, (y ?? r.top) - mh - 4);
  menu.style.left = left + 'px'; menu.style.top = top + 'px';
  requestAnimationFrame(() => menu.classList.add('is-open'));
  const list = items.filter(Boolean);
  $$('[data-i]', menu).forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); const it = list[+b.dataset.i]; closeMenu(); it.onClick?.(); }));
  const onDoc = (e) => { if (!menu.contains(e.target)) closeMenu(); };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); closeMenu(); anchor?.focus?.(); return; }
    const btns = $$('button:not([disabled])', menu); const i = btns.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); btns[(i + 1) % btns.length]?.focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); btns[(i - 1 + btns.length) % btns.length]?.focus(); }
  };
  setTimeout(() => { document.addEventListener('mousedown', onDoc); document.addEventListener('keydown', onKey, true); window.addEventListener('resize', closeMenu); }, 0);
  openMenu = { cleanup: () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey, true); window.removeEventListener('resize', closeMenu); menu.remove(); } };
  setTimeout(() => $('button:not([disabled])', menu)?.focus({ preventScroll: true }), 30);
  return menu;
}
/** Binds «…» buttons ([data-menu]) and right click on rows ([data-row]) to a menu factory (id → items). */
export function bindMenus(root, factory) {
  $$('[data-menu]', root).forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); const items = factory(b.dataset.menu, b); if (items) contextMenu(b, items); }));
  $$('[data-row]', root).forEach((row) => row.addEventListener('contextmenu', (e) => {
    const items = factory(row.dataset.row, row); if (!items) return;
    e.preventDefault(); contextMenu(null, items, { x: e.clientX, y: e.clientY });
  }));
}

// ---------------------------------------------------------------- favorites
export const starBtn = (type, id, on) => html`<button type="button" class="ws-star ${on ? 'is-on' : ''}" data-star="${type}:${id}" aria-pressed="${on}" aria-label="${t(on ? 'w3.c.unfav' : 'w3.c.fav')}" title="${t(on ? 'w3.c.unfav' : 'w3.c.fav')}">${wxIcon(on ? 'starFill' : 'star')}</button>`;
export function bindStars(root, onToggle) {
  $$('[data-star]', root).forEach((b) => b.addEventListener('click', async (e) => {
    e.preventDefault(); e.stopPropagation();
    const [type, id] = b.dataset.star.split(':');
    b.disabled = true;
    try {
      const on = await W.toggleFavorite(type, id);
      b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on));
      b.innerHTML = String(wxIcon(on ? 'starFill' : 'star'));
      b.setAttribute('aria-label', t(on ? 'w3.c.unfav' : 'w3.c.fav')); b.title = t(on ? 'w3.c.unfav' : 'w3.c.fav');
      toast(t(on ? 'w3.c.favAdded' : 'w3.c.favRemoved'), 'ok', 1400);
      onToggle?.(type, id, on);
    } catch (err) { toastError(err); }
    b.disabled = false;
  }));
}
export async function toggleFav(type, id) {
  try { const on = await W.toggleFavorite(type, id); toast(t(on ? 'w3.c.favAdded' : 'w3.c.favRemoved'), 'ok', 1400); return on; } catch (e) { toastError(e); return null; }
}

// ---------------------------------------------------------------- forms
const opt = (v, label, sel) => html`<option value="${v}" ${v === sel ? 'selected' : ''}>${label}</option>`;

/** Create / edit a project. Resolves to the saved row or null. */
export function projectDialog(p = null) {
  const v = { title: p?.title || '', description: p?.description || '', icon: p?.icon || 'projects', color: p?.color || 'gray' };
  let coverFile = null; let removeCover = false;
  const body = document.createElement('div');
  body.innerHTML = String(html`<form class="ws-form" data-f>
    <div class="ws-form__lead">
      <span data-preview>${projectBadge(v, 'ws-pico--lg')}</span>
      <label class="af-field ws-grow"><span>${t('w3.c.name')}</span><input name="title" maxlength="160" required value="${v.title}" placeholder="${t('w3.pr.namePh')}" /></label>
    </div>
    <label class="af-field"><span>${t('w3.c.description')} · ${t('common.optional')}</span><textarea name="description" rows="3" maxlength="5000" placeholder="${t('w3.pr.descPh')}">${v.description}</textarea></label>
    <div class="af-field"><span>${t('w3.pr.icon')}</span><div class="ws-picker" role="radiogroup" aria-label="${t('w3.pr.icon')}">${PROJECT_ICONS.map((n) => html`<button type="button" role="radio" class="ws-picker__i ${n === v.icon ? 'is-on' : ''}" data-icon="${n}" aria-checked="${n === v.icon}" aria-label="${n}">${ico(n)}</button>`)}</div></div>
    <div class="af-field"><span>${t('w3.pr.color')}</span><div class="ws-picker" role="radiogroup" aria-label="${t('w3.pr.color')}">${COLORS.map((c) => html`<button type="button" role="radio" class="ws-swatch ws-c--${c} ${c === v.color ? 'is-on' : ''}" data-color="${c}" aria-checked="${c === v.color}" aria-label="${t('w3.colors.' + c)}" title="${t('w3.colors.' + c)}"></button>`)}</div></div>
    <div class="af-field"><span>${t('w3.pr.cover')} · ${t('common.optional')}</span>
      <div class="af-row"><label class="wx-btn">${icon('image')}<span data-cover-label>${p?.cover_path ? t('w3.pr.coverChange') : t('w3.pr.coverPick')}</span><input type="file" hidden accept=".png,.jpg,.jpeg,.webp,.avif,.gif" data-cover /></label>
      ${p?.cover_path ? html`<button type="button" class="af-link" data-cover-rm>${t('w3.pr.coverRemove')}</button>` : ''}</div></div>
  </form>`);
  const paint = () => { $('[data-preview]', body).innerHTML = String(projectBadge(v, 'ws-pico--lg')); };
  $$('[data-icon]', body).forEach((b) => b.addEventListener('click', () => { v.icon = b.dataset.icon; $$('[data-icon]', body).forEach((x) => { x.classList.toggle('is-on', x === b); x.setAttribute('aria-checked', String(x === b)); }); paint(); }));
  $$('[data-color]', body).forEach((b) => b.addEventListener('click', () => { v.color = b.dataset.color; $$('[data-color]', body).forEach((x) => { x.classList.toggle('is-on', x === b); x.setAttribute('aria-checked', String(x === b)); }); paint(); }));
  $('[data-cover]', body).addEventListener('change', (e) => { coverFile = e.target.files?.[0] || null; removeCover = false; if (coverFile) $('[data-cover-label]', body).textContent = coverFile.name; });
  $('[data-cover-rm]', body)?.addEventListener('click', (e) => { removeCover = true; coverFile = null; e.target.textContent = t('w3.pr.coverRemoved'); });
  return modal({
    title: p ? t('w3.pr.edit') : t('w3.c.newProject'), body, size: 'md',
    actions: [{ label: t('common.cancel'), value: null }, {
      label: p ? t('common.save') : t('common.create'), primary: true,
      onClick: async (b, close, btn) => {
        const title = $('[name=title]', b).value.trim();
        if (!title) { $('[name=title]', b).setAttribute('aria-invalid', 'true'); $('[name=title]', b).focus(); return false; }
        const patch = { title, description: $('[name=description]', b).value.trim(), icon: v.icon, color: v.color };
        try {
          let row = p ? await W.updateProject(p.id, removeCover ? { ...patch, cover_path: null } : patch) : await W.createProject(patch);
          if (coverFile) { btn.textContent = t('common.wait'); row = await W.uploadCover(row.id, coverFile).catch((e) => { toastError(e); return row; }); }
          close(row);
        } catch (e) { toastError(e); return false; }
        return false;
      },
    }],
    onMount: (b) => $('[name=title]', b).addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); b.closest('.af-modal').querySelector('[data-act="1"]').click(); } }),
  });
}

/** Simple name prompt (folder / rename). */
export function nameDialog(title, value = '', { label = t('w3.c.name'), max = 160, okLabel = t('common.save') } = {}) {
  return modal({
    title, size: 'sm',
    body: html`<label class="af-field"><span>${label}</span><input data-name maxlength="${max}" value="${value}" /></label>`,
    actions: [{ label: t('common.cancel'), value: null }, {
      label: okLabel, primary: true,
      onClick: (b, close) => { const v = $('[data-name]', b).value.trim(); if (!v) return false; close(v); return false; },
    }],
    onMount: (b) => { const i = $('[data-name]', b); i.select(); i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); b.closest('.af-modal').querySelector('[data-act="1"]').click(); } }); },
  });
}

/**
 * «Переместить в…»: project (or none) + folder inside it. Resolves to { projectId, folderId } or null.
 * exclude — folder ids that cannot be a target (a folder and its subtree when moving a folder).
 */
export async function moveDialog({ projectId = null, folderId = null, exclude = new Set(), title = t('w3.c.move'), folders: withFolders = true } = {}) {
  let projects = []; let folders = [];
  try { [projects, folders] = await Promise.all([W.listProjects({ archived: false }), withFolders ? W.listFolders() : Promise.resolve([])]); } catch (e) { toastError(e); return null; }
  let pid = projectId || ''; let fid = folderId || '';
  const body = document.createElement('div');
  const paint = () => {
    const tree = folderTree(folders, pid || null).filter((x) => !exclude.has(x.folder.id));
    if (fid && !tree.some((x) => x.folder.id === fid)) fid = '';
    body.innerHTML = String(html`
      <label class="af-field"><span>${t('w3.c.project')}</span><select data-p>${opt('', t('w3.c.noProject'), pid)}${projects.map((p) => opt(p.id, p.title, pid))}</select></label>
      ${withFolders ? html`<div class="af-field"><span>${t('w3.c.folder')}</span><div class="ws-tree" role="listbox" aria-label="${t('w3.c.folder')}">
        <button type="button" role="option" class="ws-tree__i ${!fid ? 'is-on' : ''}" data-fid="" aria-selected="${!fid}">${folderIcon()}<span>${t('w3.ex.root')}</span></button>
        ${tree.map(({ folder, depth }) => html`<button type="button" role="option" class="ws-tree__i ${fid === folder.id ? 'is-on' : ''}" data-fid="${folder.id}" aria-selected="${fid === folder.id}" style="--d:${depth}">${folderIcon()}<span>${folder.name}</span></button>`)}
      </div></div>` : ''}`);
    $('[data-p]', body).addEventListener('change', (e) => { pid = e.target.value; fid = ''; paint(); });
    $$('[data-fid]', body).forEach((b) => b.addEventListener('click', () => { fid = b.dataset.fid; $$('[data-fid]', body).forEach((x) => { x.classList.toggle('is-on', x === b); x.setAttribute('aria-selected', String(x === b)); }); }));
  };
  paint();
  return modal({ title, body, size: 'sm', actions: [{ label: t('common.cancel'), value: null }, { label: t('w3.c.moveHere'), primary: true, onClick: (_, close) => { close({ projectId: pid || null, folderId: fid || null }); return false; } }] });
}

/** Create / edit a task. Resolves to the saved row, { deleted: true } or null. */
export async function taskDialog(task = null, defaults = {}) {
  let projects = []; let docs = [];
  try { [projects, docs] = await Promise.all([W.listProjects({ archived: false }), W.listDocuments({ limit: 500 })]); } catch (e) { toastError(e); return null; }
  const v = { title: '', description: '', status: 'todo', priority: 'medium', due_date: '', project_id: '', document_id: '', ...defaults, ...(task || {}) };
  v.project_id = v.project_id || ''; v.document_id = v.document_id || ''; v.due_date = v.due_date || '';
  const body = document.createElement('div');
  const paint = () => {
    const dl = docs.filter((d) => !v.project_id || d.project_id === v.project_id || d.id === v.document_id);
    body.innerHTML = String(html`<form class="ws-form" data-f>
      <label class="af-field"><span>${t('w3.c.name')}</span><input name="title" maxlength="300" required value="${v.title}" placeholder="${t('w3.tk.titlePh')}" /></label>
      <label class="af-field"><span>${t('w3.c.description')} · ${t('common.optional')}</span><textarea name="description" rows="4" maxlength="10000" placeholder="${t('w3.tk.descPh')}">${v.description}</textarea></label>
      <div class="ws-form__grid">
        <label class="af-field"><span>${t('w3.tk.status')}</span><select name="status">${TASK_STATUSES.map((s) => opt(s, t('w3.tk.st.' + s), v.status))}</select></label>
        <label class="af-field"><span>${t('w3.tk.priority')}</span><select name="priority">${TASK_PRIORITIES.map((s) => opt(s, t('w3.tk.pr.' + s), v.priority))}</select></label>
        <label class="af-field"><span>${t('w3.tk.due')}</span><input type="date" name="due_date" value="${v.due_date}" /></label>
        <label class="af-field"><span>${t('w3.c.project')}</span><select name="project_id">${opt('', t('w3.c.noProject'), v.project_id)}${projects.map((p) => opt(p.id, p.title, v.project_id))}</select></label>
      </div>
      <label class="af-field"><span>${t('w3.tk.document')} · ${t('common.optional')}</span><select name="document_id">${opt('', t('w3.tk.noDocument'), v.document_id)}${dl.map((d) => opt(d.id, d.title || t('w3.c.untitled'), v.document_id))}</select></label>
    </form>`);
    $('[name=project_id]', body).addEventListener('change', (e) => { read(); v.project_id = e.target.value; const d = docs.find((x) => x.id === v.document_id); if (d && v.project_id && d.project_id !== v.project_id) v.document_id = ''; paint(); });
  };
  const read = () => { ['title', 'description', 'status', 'priority', 'due_date', 'project_id', 'document_id'].forEach((k) => { const n = $(`[name=${k}]`, body); if (n) v[k] = n.value; }); };
  paint();
  const actions = [{ label: t('common.cancel'), value: null }, {
    label: task ? t('common.save') : t('common.create'), primary: true,
    onClick: async (b, close) => {
      read(); v.title = v.title.trim();
      if (!v.title) { $('[name=title]', b).setAttribute('aria-invalid', 'true'); $('[name=title]', b).focus(); return false; }
      const patch = { title: v.title, description: v.description.trim(), status: v.status, priority: v.priority, due_date: v.due_date || null, project_id: v.project_id || null, document_id: v.document_id || null };
      try { close(task ? await W.updateTask(task.id, patch) : await W.createTask(patch)); } catch (e) { toastError(e); return false; }
      return false;
    },
  }];
  if (task) actions.unshift({ label: t('w3.c.trash'), danger: true, onClick: async (_, close) => { try { await W.trash('task', task.id); toast(t('w3.c.trashed'), 'ok', 1600); close({ deleted: true }); } catch (e) { toastError(e); } return false; } });
  return modal({ title: task ? t('w3.tk.edit') : t('w3.c.newTask'), body, size: 'md', actions, onMount: (b) => setTimeout(() => $('[name=title]', b)?.focus(), 80) });
}

// ---------------------------------------------------------------- upload queue (bottom-right panel with progress)
let queueEl = null; let jobs = [];
function paintQueue() {
  if (!jobs.length) { queueEl?.remove(); queueEl = null; return; }
  if (!queueEl) { queueEl = document.createElement('div'); queueEl.className = 'ws-up'; queueEl.setAttribute('role', 'status'); queueEl.setAttribute('aria-live', 'polite'); document.body.appendChild(queueEl); }
  const active = jobs.filter((j) => j.state === 'up').length;
  queueEl.innerHTML = String(html`<header><b>${active ? t('w3.fl.uploading', { n: active }) : t('w3.fl.uploadDone')}</b><button type="button" class="wx-icon wx-icon--sm" data-up-close aria-label="${t('common.close')}">${icon('x')}</button></header>
    <ul>${jobs.slice(-8).map((j) => html`<li class="is-${j.state}"><span class="ws-up__name">${j.name}</span><small>${j.state === 'err' ? j.err : j.state === 'ok' ? fmtSize(j.size) : Math.round(j.p * 100) + '%'}</small>
      <span class="ws-up__bar"><i style="--p:${Math.round(j.p * 100)}%"></i></span>
      ${j.state === 'up' ? html`<button type="button" class="ws-up__x" data-abort="${j.id}" aria-label="${t('common.cancel')}">${icon('x')}</button>` : ''}</li>`)}</ul>`);
  $('[data-up-close]', queueEl).addEventListener('click', () => { jobs.filter((j) => j.state === 'up').forEach((j) => j.abort()); jobs = []; paintQueue(); });
  $$('[data-abort]', queueEl).forEach((b) => b.addEventListener('click', () => jobs.find((j) => j.id === b.dataset.abort)?.abort()));
}
/** Uploads a list of files (2 at a time) with a visible queue. Resolves to the uploaded rows. */
export async function uploadMany(fileList, { projectId = null, folderId = null } = {}) {
  const list = Array.from(fileList || []); if (!list.length) return [];
  const mine = list.map((f, i) => ({ id: 'u' + Date.now().toString(36) + i, name: f.name, size: f.size, p: 0, state: 'wait', file: f, abort: () => {} }));
  jobs = [...jobs.filter((j) => j.state === 'up' || j.state === 'wait'), ...mine];
  paintQueue();
  const done = [];
  let k = 0;
  const worker = async () => {
    while (k < mine.length) {
      const j = mine[k++];
      j.state = 'up'; paintQueue();
      const up = W.uploadFile(j.file, { projectId, folderId, onProgress: (p) => { j.p = p; const bar = queueEl?.querySelector(`[data-abort="${j.id}"]`)?.closest('li'); if (bar) { bar.querySelector('i').style.setProperty('--p', Math.round(p * 100) + '%'); bar.querySelector('small').textContent = Math.round(p * 100) + '%'; } } });
      j.abort = up.abort;
      try { done.push(await up.promise); j.state = 'ok'; j.p = 1; } catch (e) { j.state = 'err'; j.err = t(e.i18n || 'errors.generic', { mb: e.mb }); }
      paintQueue();
    }
  };
  await Promise.all([worker(), worker()]);
  setTimeout(() => { if (jobs.every((j) => j.state !== 'up' && j.state !== 'wait')) { jobs = jobs.filter((j) => j.state === 'err'); paintQueue(); } }, 4000);
  return done;
}
/** Drag & drop of files from the computer onto an element. */
export function bindDropzone(el, onFiles) {
  let depth = 0;
  const has = (e) => Array.from(e.dataTransfer?.types || []).includes('Files');
  el.addEventListener('dragenter', (e) => { if (!has(e)) return; e.preventDefault(); depth++; el.classList.add('is-drop'); });
  el.addEventListener('dragover', (e) => { if (has(e)) e.preventDefault(); });
  el.addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) el.classList.remove('is-drop'); });
  el.addEventListener('drop', (e) => { if (!has(e)) return; e.preventDefault(); depth = 0; el.classList.remove('is-drop'); onFiles(e.dataTransfer.files); });
}

/** Entity → route. */
export function hrefOf(type, row) {
  if (!row) return '#/overview';
  switch (type) {
    case 'project': return '#/projects/' + row.id;
    case 'document': return '#/documents/' + row.id;
    case 'task': return '#/tasks?open=' + row.id;
    case 'file': return row.project_id ? `#/projects/${row.project_id}?tab=files&open=${row.id}` : `#/files?scope=none&open=${row.id}`;
    case 'folder': return row.project_id ? `#/projects/${row.project_id}?tab=documents&f=${row.id}` : `#/documents?scope=none&f=${row.id}`;
    default: return '#/overview';
  }
}
export const titleOf = (type, row) => (type === 'file' || type === 'folder' ? row?.name : row?.title) || t('w3.c.untitled');
export { esc };
