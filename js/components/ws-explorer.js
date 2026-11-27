// =====================================================================
// AF STUDIO Phase 3 — Explorer: folders + documents or files of one scope
// (a project, or «Без проекта»). Used by the project page and by Documents / Files.
// Folders are shared by documents and files of the same scope (one structure of materials).
// Drag a row onto a folder or onto the path to move it; drop files from the computer to upload.
// =====================================================================
import { t } from '../core/i18n.js';
import { html, raw, icon, fmtRelative, fmtDateTime, fmtSize, fmtDate, confirmDialog, modal, toast, skeleton, $, $$ } from '../core/ui.js';
import { navigate } from '../core/router.js';
import * as W from '../core/ws-api.js';
import { sortItems, matches, foldersIn, folderPath, subtreeIds, FILE_GROUPS, groupOf } from '../core/ws-model.js';
import {
  contextMenu, bindMenus, starBtn, bindStars, nameDialog, moveDialog, taskDialog, uploadMany, bindDropzone,
  folderIcon, fileBadge, toastError, errorNote, toggleFav, typeIcon,
} from './ws-ui.js';

const GROUPS = ['all', ...Object.keys(FILE_GROUPS), 'other'];

/**
 * @param {HTMLElement} el
 * @param {{kind:'documents'|'files', projectId:string|null, folderId?:string|null, openId?:string|null,
 *          onFolder?:(id:string|null)=>void, readOnly?:boolean}} o
 */
export function mountExplorer(el, o) {
  const kind = o.kind; const pid = o.projectId || null;
  let folderId = o.folderId || null; let q = ''; let sort = kind === 'files' ? 'created' : 'updated'; let group = 'all';
  let folders = []; let items = []; let favs = new Set(); let thumbs = {}; let otherCount = {};
  let alive = true;

  el.innerHTML = String(html`<div class="ws-ex" data-ex>
    <div class="ws-ex__bar">
      <nav class="ws-path" data-path aria-label="${t('w3.ex.path')}"></nav>
      <div class="ws-ex__tools">
        <label class="wx-filter">${icon('search')}<input type="search" data-q placeholder="${t(kind === 'files' ? 'w3.fl.filter' : 'w3.doc.filter')}" aria-label="${t('w3.c.search')}" /></label>
        <select class="ws-select" data-sort aria-label="${t('w3.c.sort')}">${(kind === 'files' ? ['created', 'name', 'size', 'type'] : ['updated', 'created', 'name']).map((s) => html`<option value="${s}" ${s === sort ? 'selected' : ''}>${t('w3.sort.' + s)}</option>`)}</select>
        <button type="button" class="wx-btn" data-new-folder>${folderIcon()}<span>${t('w3.c.newFolder')}</span></button>
        ${kind === 'files'
          ? html`<label class="wx-btn wx-btn--primary">${icon('upload')}<span>${t('w3.c.upload')}</span><input type="file" multiple hidden data-up /></label>`
          : html`<button type="button" class="wx-btn wx-btn--primary" data-new-doc>${icon('plus')}<span>${t('w3.c.newDoc')}</span></button>`}
      </div>
    </div>
    ${kind === 'files' ? html`<div class="af-chips ws-ex__groups" data-groups></div>` : ''}
    <div class="ws-ex__list" data-list>${skeleton(4, 'af-skel-row')}</div>
    ${kind === 'files' ? html`<p class="ws-ex__drop">${icon('upload')}<span>${t('w3.fl.dropHint', { mb: 50 })}</span></p>` : ''}
  </div>`);
  const listEl = $('[data-list]', el);

  async function load() {
    try {
      const [f, it, fv] = await Promise.all([
        W.listFolders({ projectId: pid }),
        kind === 'files' ? W.listFiles({ projectId: pid }) : W.listDocuments({ projectId: pid }),
        W.favorites(),
      ]);
      folders = f; items = it; favs = fv;
      // the other kind's counts so a folder shows «3 документа · 2 файла»
      const other = await (kind === 'files' ? W.listDocuments({ projectId: pid }) : W.listFiles({ projectId: pid })).catch(() => []);
      otherCount = {}; other.forEach((x) => { if (x.folder_id) otherCount[x.folder_id] = (otherCount[x.folder_id] || 0) + 1; });
      if (kind === 'files') thumbs = await W.fileThumbs(items).catch(() => ({}));
    } catch (e) { if (alive) listEl.innerHTML = String(errorNote(e)); return; }
    if (!alive) return;
    if (folderId && !folders.some((x) => x.id === folderId)) folderId = null;
    paint();
    if (o.openId) { const f = items.find((x) => x.id === o.openId); o.openId = null; if (f && kind === 'files') fileInfo(f); }
  }

  const setFolder = (id) => { folderId = id || null; q = ''; $('[data-q]', el).value = ''; o.onFolder?.(folderId); paint(); };

  function paintPath() {
    const path = folderPath(folders, folderId);
    $('[data-path]', el).innerHTML = String(html`<button type="button" class="ws-path__i" data-go="" data-drop-folder="">${icon('home')}<span>${t('w3.ex.root')}</span></button>
      ${path.map((f) => html`<span class="ws-path__sep">/</span><button type="button" class="ws-path__i" data-go="${f.id}" data-drop-folder="${f.id}">${f.name}</button>`)}`);
    $$('[data-go]', el).forEach((b) => b.addEventListener('click', () => setFolder(b.dataset.go)));
  }

  function paintGroups() {
    const box = $('[data-groups]', el); if (!box) return;
    const present = GROUPS.filter((g) => g === 'all' || items.some((f) => groupOf(f.ext) === g));
    if (!present.includes(group)) group = 'all';
    box.innerHTML = present.length > 2 ? String(html`${present.map((g) => html`<button type="button" class="af-chip ${g === group ? 'is-on' : ''}" data-g="${g}" aria-pressed="${g === group}">${t('w3.fl.g.' + g)}${g === 'all' ? '' : html` <span class="af-num">${items.filter((f) => groupOf(f.ext) === g).length}</span>`}</button>`)}`) : '';
    $$('[data-g]', box).forEach((b) => b.addEventListener('click', () => { group = b.dataset.g; paint(); }));
  }

  const countIn = (fid) => items.filter((x) => x.folder_id === fid).length + (otherCount[fid] || 0) + folders.filter((x) => x.parent_id === fid).length;

  function folderRow(f) {
    const n = countIn(f.id);
    return html`<div class="ws-row ws-row--folder" data-row="folder:${f.id}" data-drop-folder="${f.id}" draggable="true" data-drag="folder:${f.id}">
      <button type="button" class="ws-row__main" data-open-folder="${f.id}"><span class="ws-row__ico ws-ink--${f.color}">${folderIcon()}</span>
        <span class="ws-row__txt"><b>${f.name}</b><small>${n ? t('w3.ex.items', { n }) : t('w3.ex.emptyFolder')}</small></span></button>
      <span class="ws-row__meta">${fmtRelative(f.updated_at)}</span>
      ${starBtn('folder', f.id, favs.has('folder:' + f.id))}
      <button type="button" class="wx-icon wx-icon--sm ws-row__more" data-menu="folder:${f.id}" aria-label="${t('w3.c.more')}">${icon('more')}</button></div>`;
  }
  function docRow(d, withPath) {
    const path = withPath ? folderPath(folders, d.folder_id).map((x) => x.name).join(' / ') : '';
    return html`<div class="ws-row" data-row="document:${d.id}" draggable="true" data-drag="document:${d.id}">
      <a class="ws-row__main" href="#/documents/${d.id}"><span class="ws-row__ico">${typeIcon('document')}</span>
        <span class="ws-row__txt"><b>${d.title || t('w3.c.untitled')}</b><small>${path ? path + ' · ' : ''}${t('w3.doc.words', { n: d.word_count || 0 })}</small></span></a>
      <span class="ws-row__meta" title="${fmtDateTime(d.updated_at)}">${fmtRelative(d.updated_at)}</span>
      ${starBtn('document', d.id, favs.has('document:' + d.id))}
      <button type="button" class="wx-icon wx-icon--sm ws-row__more" data-menu="document:${d.id}" aria-label="${t('w3.c.more')}">${icon('more')}</button></div>`;
  }
  function fileRow(f, withPath) {
    const path = withPath ? folderPath(folders, f.folder_id).map((x) => x.name).join(' / ') : '';
    return html`<div class="ws-row" data-row="file:${f.id}" draggable="true" data-drag="file:${f.id}">
      <button type="button" class="ws-row__main" data-open-file="${f.id}"><span class="ws-row__ico ws-row__ico--file">${thumbs[f.path] ? html`<img src="${thumbs[f.path]}" alt="" loading="lazy" />` : fileBadge(f)}</span>
        <span class="ws-row__txt"><b>${f.name}</b><small>${path ? path + ' · ' : ''}${fmtSize(f.size)} · ${(f.ext || '').toUpperCase()}</small></span></button>
      <span class="ws-row__meta" title="${fmtDateTime(f.created_at)}">${fmtRelative(f.created_at)}</span>
      ${starBtn('file', f.id, favs.has('file:' + f.id))}
      <button type="button" class="wx-icon wx-icon--sm ws-row__more" data-menu="file:${f.id}" aria-label="${t('w3.c.more')}">${icon('more')}</button></div>`;
  }

  function paint() {
    if (!alive) return;
    paintPath(); paintGroups();
    const searching = !!q.trim();
    const subs = searching ? folders.filter((f) => (f.project_id || null) === pid && matches(f, q)) : foldersIn(folders, pid, folderId);
    let rows = items.filter((x) => (searching ? matches(x, q) : (x.folder_id || null) === folderId));
    if (kind === 'files' && group !== 'all') rows = rows.filter((f) => groupOf(f.ext) === group);
    rows = sortItems(rows, sort);
    if (!subs.length && !rows.length) {
      listEl.innerHTML = String(searching || group !== 'all'
        ? html`<p class="wxo-note">${t('w3.c.nothing')}</p>`
        : html`<div class="wxo-empty">${kind === 'files' ? icon('upload') : typeIcon('document')}<b>${t(folderId ? 'w3.ex.emptyFolder' : kind === 'files' ? 'w3.fl.empty' : 'w3.doc.empty')}</b>
          <p>${t(kind === 'files' ? 'w3.fl.emptyText' : 'w3.doc.emptyText')}</p>
          <div class="af-row">${kind === 'files' ? html`<button type="button" class="wx-btn wx-btn--primary" data-up2>${icon('upload')}<span>${t('w3.c.upload')}</span></button>` : html`<button type="button" class="wx-btn wx-btn--primary" data-new-doc2>${icon('plus')}<span>${t('w3.c.newDoc')}</span></button>`}</div></div>`);
      $('[data-up2]', listEl)?.addEventListener('click', () => $('[data-up]', el)?.click());
      $('[data-new-doc2]', listEl)?.addEventListener('click', newDoc);
      bindDrops();
      return;
    }
    listEl.innerHTML = String(html`${subs.map(folderRow)}${rows.map((x) => (kind === 'files' ? fileRow(x, searching) : docRow(x, searching)))}`);
    $$('[data-open-folder]', listEl).forEach((b) => b.addEventListener('click', () => setFolder(b.dataset.openFolder)));
    $$('[data-open-file]', listEl).forEach((b) => b.addEventListener('click', () => { const f = items.find((x) => x.id === b.dataset.openFile); if (f) fileInfo(f); }));
    bindStars(listEl, (type, id, on) => { const k = type + ':' + id; if (on) favs.add(k); else favs.delete(k); });
    bindMenus(listEl, menuFor);
    bindDrags(); bindDrops();
  }

  // ------------------------------------------------ menus
  function menuFor(key) {
    const [type, id] = key.split(':');
    if (type === 'folder') {
      const f = folders.find((x) => x.id === id); if (!f) return null;
      return [
        { label: t('w3.c.open'), icon: 'arrowR', onClick: () => setFolder(id) },
        { label: t('w3.c.rename'), icon: 'builder', onClick: () => renameFolder(f) },
        { label: t('w3.c.move'), icon: 'projects', onClick: () => moveFolder(f) },
        { label: favs.has(key) ? t('w3.c.unfav') : t('w3.c.fav'), icon: 'wx:star', onClick: async () => { const on = await toggleFav('folder', id); if (on !== null) { if (on) favs.add(key); else favs.delete(key); paint(); } } },
        'sep',
        { label: t('w3.ex.deleteFolder'), icon: 'trash', danger: true, onClick: () => removeFolder(f) },
      ];
    }
    const it = items.find((x) => x.id === id); if (!it) return null;
    const fav = { label: favs.has(key) ? t('w3.c.unfav') : t('w3.c.fav'), icon: 'wx:star', onClick: async () => { const on = await toggleFav(type, id); if (on !== null) { if (on) favs.add(key); else favs.delete(key); paint(); } } };
    if (type === 'document') {
      return [
        { label: t('w3.c.open'), icon: 'arrowR', onClick: () => navigate('/documents/' + id) },
        { label: t('w3.c.rename'), icon: 'builder', onClick: () => rename('document', it) },
        { label: t('w3.c.duplicate'), icon: 'copy', onClick: async () => { try { await W.duplicateDocument(id, t('w3.doc.copySuffix')); toast(t('w3.doc.duplicated'), 'ok', 1600); load(); } catch (e) { toastError(e); } } },
        { label: t('w3.c.move'), icon: 'projects', onClick: () => moveItem('document', it) },
        { label: t('w3.doc.addTask'), icon: 'wx:tasks', onClick: () => taskDialog(null, { project_id: it.project_id, document_id: it.id }).then((r) => r && toast(t('w3.tk.created'), 'ok', 1600)) },
        fav, 'sep',
        { label: t('w3.c.trash'), icon: 'trash', danger: true, onClick: () => trashItem('document', it) },
      ];
    }
    return [
      { label: t('w3.fl.info'), icon: 'eye', onClick: () => fileInfo(it) },
      { label: t('common.download'), icon: 'download', onClick: () => download(it) },
      { label: t('w3.c.rename'), icon: 'builder', onClick: () => rename('file', it) },
      { label: t('w3.c.move'), icon: 'projects', onClick: () => moveItem('file', it) },
      fav, 'sep',
      { label: t('w3.c.trash'), icon: 'trash', danger: true, onClick: () => trashItem('file', it) },
    ];
  }

  // ------------------------------------------------ actions
  async function newDoc() {
    try { const d = await W.createDocument({ projectId: pid, folderId }); navigate('/documents/' + d.id); } catch (e) { toastError(e); }
  }
  async function newFolder() {
    const name = await nameDialog(t('w3.c.newFolder'), '', { okLabel: t('common.create'), max: 120 });
    if (!name) return;
    try { await W.createFolder({ name, projectId: pid, parentId: folderId }); load(); } catch (e) { toastError(e); }
  }
  async function renameFolder(f) {
    const name = await nameDialog(t('w3.c.rename'), f.name, { max: 120 }); if (!name || name === f.name) return;
    try { await W.updateFolder(f.id, { name }); load(); } catch (e) { toastError(e); }
  }
  async function moveFolder(f) {
    const r = await moveDialog({ projectId: pid, folderId: f.parent_id, exclude: subtreeIds(folders, f.id) });
    if (!r) return;
    try { await W.updateFolder(f.id, { project_id: r.projectId, parent_id: r.folderId }); toast(t('w3.c.moved'), 'ok', 1600); load(); } catch (e) { toastError(e); }
  }
  async function removeFolder(f) {
    if (!(await confirmDialog(t('w3.ex.deleteFolder'), t('w3.ex.deleteFolderText', { name: f.name }), { danger: true, okLabel: t('common.delete') }))) return;
    try { await W.deleteFolder(f.id); if (folderId === f.id) folderId = f.parent_id || null; load(); } catch (e) { toastError(e); }
  }
  async function rename(type, it) {
    const cur = type === 'file' ? it.name : it.title;
    const name = await nameDialog(t('w3.c.rename'), cur || '', { max: 200 }); if (!name || name === cur) return;
    try {
      if (type === 'file') await W.updateFile(it.id, { name }); else await W.updateDocument(it.id, { title: name });
      load();
    } catch (e) { toastError(e); }
  }
  async function moveItem(type, it, target = null) {
    const r = target || await moveDialog({ projectId: it.project_id, folderId: it.folder_id });
    if (!r) return;
    try {
      const patch = { project_id: r.projectId, folder_id: r.folderId };
      if (type === 'file') await W.updateFile(it.id, patch); else await W.updateDocument(it.id, patch);
      toast(t('w3.c.moved'), 'ok', 1600); load();
    } catch (e) { toastError(e); }
  }
  async function trashItem(type, it) {
    try { await W.trash(type, it.id); toast(t('w3.c.trashed'), 'ok', 2500); load(); } catch (e) { toastError(e); }
  }
  async function download(f) {
    const url = await W.fileUrl(f, { download: true });
    if (!url) { toast(t('errors.generic'), 'err'); return; }
    const a = document.createElement('a'); a.href = url; a.rel = 'noopener'; a.download = f.name; document.body.appendChild(a); a.click(); a.remove();
  }

  async function fileInfo(f) {
    W.touch('file', f.id);
    const g = groupOf(f.ext);
    const body = document.createElement('div');
    const path = folderPath(folders, f.folder_id).map((x) => x.name).join(' / ');
    body.innerHTML = String(html`<div class="ws-info">
      <div class="ws-info__preview" data-prev>${fileBadge(f)}</div>
      <dl class="ws-info__props">
        <div><dt>${t('w3.c.type')}</dt><dd>${t('w3.fl.g.' + g)} · ${(f.ext || '').toUpperCase()}</dd></div>
        <div><dt>${t('w3.c.size')}</dt><dd>${fmtSize(f.size)}</dd></div>
        <div><dt>${t('w3.c.folder')}</dt><dd>${path || t('w3.ex.root')}</dd></div>
        <div><dt>${t('w3.fl.uploadedAt')}</dt><dd>${fmtDateTime(f.created_at)}</dd></div>
        ${f.updated_at && f.updated_at !== f.created_at ? html`<div><dt>${t('w3.c.updated')}</dt><dd>${fmtDate(f.updated_at)}</dd></div>` : ''}
      </dl></div>`);
    const opens = ['pdf', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'avif', 'svg', 'txt', 'md', 'csv', 'json', 'mp3', 'wav', 'm4a', 'mp4', 'mov', 'webm'].includes(f.ext);
    const res = modal({
      title: f.name, body, size: 'lg',
      actions: [
        { label: t('w3.c.trash'), danger: true, value: 'trash' },
        { label: t('w3.c.move'), value: 'move' },
        { label: t('w3.c.rename'), value: 'rename' },
        ...(opens ? [{ label: t('w3.fl.openTab'), value: 'tab' }] : []),
        { label: t('common.download'), primary: true, value: 'download' },
      ],
    });
    // preview: images inline, text formats as escaped text (first 64 KB). Other types are only downloaded.
    if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif', 'svg'].includes(f.ext)) {
      const url = await W.fileUrl(f);
      const box = $('[data-prev]', body); if (url && box) { box.innerHTML = ''; const img = new Image(); img.alt = f.name; img.src = url; box.appendChild(img); box.classList.add('is-img'); }
    } else if (['mp3', 'wav', 'm4a', 'mp4', 'mov', 'webm'].includes(f.ext)) {
      const url = await W.fileUrl(f);
      const box = $('[data-prev]', body);
      if (url && box) { box.innerHTML = ''; const m = document.createElement(groupOf(f.ext) === 'media' && ['mp3', 'wav', 'm4a'].includes(f.ext) ? 'audio' : 'video'); m.controls = true; m.preload = 'metadata'; m.src = url; box.appendChild(m); box.classList.add('is-img'); }
    } else if (['txt', 'md', 'csv', 'json'].includes(f.ext) && f.size < 2 * 1048576) {
      const url = await W.fileUrl(f);
      try {
        const txt = (await (await fetch(url)).text()).slice(0, 65536);
        const box = $('[data-prev]', body); if (box) { box.innerHTML = ''; const pre = document.createElement('pre'); pre.className = 'ws-info__text'; pre.textContent = txt; box.appendChild(pre); box.classList.add('is-text'); }
      } catch (_) { /* preview is optional */ }
    }
    if (!opens) { const box = $('[data-prev]', body); if (box) box.insertAdjacentHTML('beforeend', String(html`<p class="ws-info__hint">${t('w3.fl.noPreview')}</p>`)); }
    const act = await res;
    if (act === 'tab') { const url = await W.fileUrl(f); if (url) window.open(url, '_blank', 'noopener,noreferrer'); }
    if (act === 'download') download(f);
    if (act === 'rename') rename('file', f);
    if (act === 'move') moveItem('file', f);
    if (act === 'trash') trashItem('file', f);
  }

  // ------------------------------------------------ drag & drop (move inside the explorer)
  function bindDrags() {
    $$('[data-drag]', listEl).forEach((row) => {
      row.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/x-ws', row.dataset.drag); e.dataTransfer.effectAllowed = 'move'; row.classList.add('is-drag'); });
      row.addEventListener('dragend', () => row.classList.remove('is-drag'));
    });
  }
  function bindDrops() {
    $$('[data-drop-folder]', el).forEach((tg) => {
      if (tg.dataset.dropBound) return; tg.dataset.dropBound = '1';
      tg.addEventListener('dragover', (e) => { if (Array.from(e.dataTransfer.types).includes('text/x-ws')) { e.preventDefault(); tg.classList.add('is-target'); } });
      tg.addEventListener('dragleave', () => tg.classList.remove('is-target'));
      tg.addEventListener('drop', async (e) => {
        const key = e.dataTransfer.getData('text/x-ws'); tg.classList.remove('is-target');
        if (!key) return; e.preventDefault(); e.stopPropagation();
        const [type, id] = key.split(':'); const target = tg.dataset.dropFolder || null;
        if (type === 'folder') {
          const f = folders.find((x) => x.id === id);
          if (!f || id === target || (target && subtreeIds(folders, id).has(target)) || (f.parent_id || null) === target) return;
          try { await W.updateFolder(id, { parent_id: target, project_id: pid }); toast(t('w3.c.moved'), 'ok', 1400); load(); } catch (err) { toastError(err); }
          return;
        }
        const it = items.find((x) => x.id === id);
        if (!it || (it.folder_id || null) === target) return;
        moveItem(type, it, { projectId: pid, folderId: target });
      });
    });
  }

  // ------------------------------------------------ toolbar
  $('[data-q]', el).addEventListener('input', (e) => { q = e.target.value; paint(); });
  $('[data-sort]', el).addEventListener('change', (e) => { sort = e.target.value; paint(); });
  $('[data-new-folder]', el).addEventListener('click', newFolder);
  $('[data-new-doc]', el)?.addEventListener('click', newDoc);
  const up = $('[data-up]', el);
  const doUpload = async (files) => { const rows = await uploadMany(files, { projectId: pid, folderId }); if (rows.length) { toast(t('w3.fl.uploaded', { n: rows.length }), 'ok', 2000); load(); } };
  up?.addEventListener('change', () => { const files = Array.from(up.files || []); up.value = ''; doUpload(files); });
  if (kind === 'files') bindDropzone($('[data-ex]', el), doUpload);

  const off = W.onChanged((d) => { if (!d.quiet && ['document', 'file', 'folder'].includes(d.type)) clearTimeout(reloadT), reloadT = setTimeout(load, 250); });
  let reloadT = 0;
  load();
  return { reload: load, destroy: () => { alive = false; off(); clearTimeout(reloadT); } };
}
export { raw };
