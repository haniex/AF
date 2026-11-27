// =====================================================================
// AF STUDIO Phase 3 — document editor (#/documents/:id).
// Clean writing area: title, block toolbar, Markdown shortcuts (#, ##, -, 1., [], >, ```, ---),
// checklists, tables, code, links. Autosave to Supabase (+ Ctrl/⌘ S), versions, conflict detection
// between tabs / devices, export to Markdown / HTML, linked tasks.
// Stored HTML is always passed through the whitelist sanitizer (core/ws-sanitize.js).
// =====================================================================
import { t } from '../core/i18n.js';
import { html, raw, icon, fmtRelative, fmtDateTime, fmtDate, toast, modal, confirmDialog, emptyState, skeleton, $, $$ } from '../core/ui.js';
import { navigate } from '../core/router.js';
import * as W from '../core/ws-api.js';
import { sanitizeHtml, htmlToText, htmlToMarkdown, safeHref } from '../core/ws-sanitize.js';
import { textStats, folderPath, sortItems, dueState, localDay } from '../core/ws-model.js';
import { contextMenu, moveDialog, taskDialog, nameDialog, toastError, errorNote, priorityPill, toggleFav, projectBadge } from '../components/ws-ui.js';
import { wxIcon } from '../core/wx-icons.js';

const AUTOSAVE_MS = 1200;
const VERSION_EVERY = 10 * 60 * 1000;
const BLOCKS = ['p', 'h1', 'h2', 'h3', 'blockquote', 'pre'];
const SVG = (d) => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const TB = {
  bold: SVG('<path d="M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z"/>'),
  italic: SVG('<path d="M14 5h-4M14 19h-4M14 5l-4 14"/>'),
  underline: SVG('<path d="M7 5v6a5 5 0 0 0 10 0V5M6 20h12"/>'),
  strike: SVG('<path d="M5 12h14M16 7.5C15.4 6 13.9 5 12 5c-2.5 0-4 1.3-4 3 0 1.4 1 2.3 3 2.8M8 16.5c.6 1.5 2.1 2.5 4 2.5 2.5 0 4-1.3 4-3"/>'),
  code: SVG('<path d="m9 8-4 4 4 4M15 8l4 4-4 4"/>'),
  link: SVG('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'),
  ul: SVG('<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>'),
  ol: SVG('<path d="M10 6h10M10 12h10M10 18h10M4 5h1v4M4 9h2M4 14.5a1 1 0 0 1 2 0c0 .8-2 1.5-2 2.5h2"/>'),
  check: SVG('<rect x="3.5" y="4.5" width="6" height="6" rx="1.5"/><path d="m5 7.5 1.2 1.2L8.3 6.4M13 7.5h7.5M3.5 15.5h6v-1.5M13 16.5h7.5"/>'),
  quote: SVG('<path d="M6 7h4v4H7v1a2 2 0 0 0 2 2M14 7h4v4h-3v1a2 2 0 0 0 2 2"/>'),
  table: SVG('<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M3.5 9.5h17M3.5 14.5h17M9.5 4.5v15"/>'),
  hr: SVG('<path d="M4 12h16"/>'),
  undo: SVG('<path d="M9 7 5 11l4 4M5 11h9a5 5 0 0 1 0 10h-2"/>'),
  redo: SVG('<path d="m15 7 4 4-4 4M19 11h-9a5 5 0 0 0 0 10h2"/>'),
};

export async function render(el, { params }) {
  el.innerHTML = String(skeleton(1, 'af-skel-card'));
  let doc; let project = null; let folders = [];
  try { doc = await W.getDocument(params.id); } catch (e) { el.innerHTML = String(errorNote(e)); return undefined; }
  if (!el.isConnected) return undefined;
  if (!doc || doc.deleted_at) {
    el.innerHTML = String(emptyState(t(doc ? 'w3.doc.inTrash' : 'w3.doc.notFound'), doc ? t('w3.doc.inTrashText') : '', html`<a class="wx-btn" href="${doc ? '#/trash' : '#/documents'}">${t(doc ? 'w3.tr.title' : 'w3.doc.all')}</a>`));
    return undefined;
  }
  try { [project, folders] = await Promise.all([doc.project_id ? W.getProject(doc.project_id) : null, W.listFolders()]); } catch (_) { /* path is optional */ }
  let favs = new Set(); try { favs = await W.favorites(); } catch (_) { /* optional */ }
  W.touch('document', doc.id);

  let dirty = false; let saving = false; let saveTimer = 0; let lastSavedAt = doc.updated_at; let lastVersionAt = Date.now();
  let firstSave = true; let failed = false; let conflictOpen = false;
  const original = { title: doc.title, content_html: doc.content_html, word_count: doc.word_count, id: doc.id, workspace_id: doc.workspace_id };

  el.innerHTML = String(html`<div class="ws-doc" data-doc>
    <header class="ws-doc__top">
      <nav class="ws-doc__path" data-path></nav>
      <div class="ws-doc__acts">
        <span class="ws-doc__status" data-status role="status" aria-live="polite"></span>
        <button type="button" class="wx-icon ws-star" data-fav aria-pressed="false"></button>
        <button type="button" class="wx-btn" data-history>${icon('clock')}<span>${t('w3.doc.history')}</span></button>
        <button type="button" class="wx-icon" data-more aria-label="${t('w3.c.more')}">${icon('more')}</button>
      </div>
    </header>
    <div class="ws-doc__tb" role="toolbar" aria-label="${t('w3.doc.toolbar')}">
      <select class="ws-select ws-doc__block" data-block aria-label="${t('w3.doc.blockType')}">${BLOCKS.map((b) => html`<option value="${b}">${t('w3.doc.b.' + b)}</option>`)}</select>
      <span class="ws-doc__sep"></span>
      ${tb('bold', 'Ctrl B')}${tb('italic', 'Ctrl I')}${tb('underline', 'Ctrl U')}${tb('strike')}${tb('code')}${tb('link')}
      <span class="ws-doc__sep"></span>
      ${tb('ul')}${tb('ol')}${tb('check')}${tb('quote')}${tb('table')}${tb('hr')}
      <span class="ws-doc__sep"></span>
      ${tb('undo', 'Ctrl Z')}${tb('redo', 'Ctrl Shift Z')}
      <span class="ws-doc__tabletools" data-tabletools hidden>
        <span class="ws-doc__sep"></span>
        <button type="button" class="ws-doc__txtbtn" data-tcmd="row">${t('w3.doc.t.row')}</button>
        <button type="button" class="ws-doc__txtbtn" data-tcmd="col">${t('w3.doc.t.col')}</button>
        <button type="button" class="ws-doc__txtbtn" data-tcmd="delrow">${t('w3.doc.t.delRow')}</button>
        <button type="button" class="ws-doc__txtbtn" data-tcmd="delcol">${t('w3.doc.t.delCol')}</button>
        <button type="button" class="ws-doc__txtbtn is-danger" data-tcmd="deltable">${t('w3.doc.t.delTable')}</button>
      </span>
    </div>
    <div class="ws-doc__page">
      <textarea class="ws-doc__title" data-title rows="1" maxlength="200" placeholder="${t('w3.c.untitled')}" aria-label="${t('w3.c.name')}"></textarea>
      <div class="ws-doc__body" data-body contenteditable="true" spellcheck="true" role="textbox" aria-multiline="true" aria-label="${t('w3.doc.body')}" data-placeholder="${t('w3.doc.placeholder')}"></div>
      <section class="ws-doc__tasks" data-tasks aria-label="${t('w3.doc.tasks')}"></section>
    </div>
    <footer class="ws-doc__foot" data-foot></footer>
  </div>`);
  function tb(cmd, key = '') { return html`<button type="button" class="wx-icon ws-doc__btn" data-cmd="${cmd}" aria-label="${t('w3.doc.cmd.' + cmd)}${key ? ' (' + key + ')' : ''}" title="${t('w3.doc.cmd.' + cmd)}${key ? ' · ' + key : ''}">${raw(TB[cmd])}</button>`; }

  const titleEl = $('[data-title]', el); const body = $('[data-body]', el);
  titleEl.value = doc.title || '';
  body.innerHTML = sanitizeHtml(doc.content_html) || '<p><br></p>';
  try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch (_) { /* old browsers */ }
  const autosize = () => { titleEl.style.height = 'auto'; titleEl.style.height = titleEl.scrollHeight + 'px'; };
  autosize();
  if (!doc.title && !htmlToText(doc.content_html)) setTimeout(() => titleEl.focus(), 60);
  crumb();

  // ------------------------------------------------ header: path, favorite, status
  function crumb() { window.dispatchEvent(new CustomEvent('af:crumb', { detail: { label: titleEl.value.trim() || t('w3.c.untitled') } })); }
  function paintPath() {
    const path = folderPath(folders, doc.folder_id);
    $('[data-path]', el).innerHTML = String(html`${project ? html`<a href="#/projects/${project.id}?tab=documents">${projectBadge(project, 'ws-pico--xs')}<span>${project.title}</span></a>` : html`<a href="#/documents?scope=none">${t('w3.c.noProject')}</a>`}
      ${path.map((f) => html`<span class="ws-path__sep">/</span><a href="${project ? `#/projects/${project.id}?tab=documents&f=${f.id}` : `#/documents?scope=none&f=${f.id}`}">${f.name}</a>`)}`);
  }
  function paintFav() {
    const on = favs.has('document:' + doc.id); const b = $('[data-fav]', el);
    b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on));
    b.setAttribute('aria-label', t(on ? 'w3.c.unfav' : 'w3.c.fav')); b.title = t(on ? 'w3.c.unfav' : 'w3.c.fav');
    b.innerHTML = String(wxIcon(on ? 'starFill' : 'star'));
  }
  function status(kind) {
    const s = $('[data-status]', el); if (!s) return;
    s.className = 'ws-doc__status is-' + kind;
    s.textContent = kind === 'saving' ? t('w3.doc.saving') : kind === 'dirty' ? t('w3.doc.unsaved') : kind === 'error' ? t('w3.doc.saveError') : kind === 'conflict' ? t('w3.doc.conflictShort') : t('w3.doc.savedAt', { when: fmtRelative(lastSavedAt) });
    s.title = kind === 'saved' ? fmtDateTime(lastSavedAt) : '';
  }
  function foot() {
    const st = textStats(body.innerText);
    $('[data-foot]', el).textContent = `${t('w3.doc.words', { n: st.words })} · ${t('w3.doc.minutes', { n: st.minutes })} · ${t('w3.c.created')} ${fmtDateTime(doc.created_at)}`;
    body.classList.toggle('is-empty', !body.innerText.trim() && !body.querySelector('table, hr, ul, ol, pre, blockquote'));
  }
  paintPath(); paintFav(); status('saved'); foot();
  const statusTick = setInterval(() => { if (!dirty && !saving && !failed) status('saved'); }, 30000);

  // ------------------------------------------------ saving
  const markDirty = () => { dirty = true; failed = false; status('dirty'); clearTimeout(saveTimer); saveTimer = setTimeout(() => save(), AUTOSAVE_MS); foot(); };
  async function save({ manual = false, force = false } = {}) {
    clearTimeout(saveTimer);
    if (saving) { saveTimer = setTimeout(() => save({ manual, force }), 400); return; }
    if (!dirty && !manual) return;
    saving = true; status('saving');
    const clean = sanitizeHtml(body.innerHTML);
    const text = htmlToText(clean).slice(0, 400000);
    const patch = { title: titleEl.value.trim().slice(0, 200), content_html: clean, content_text: text, word_count: textStats(text).words };
    try {
      if (firstSave && (original.content_html || original.title) && (patch.content_html !== original.content_html || patch.title !== original.title)) {
        await W.saveVersion(original).catch(() => {}); // the state before this editing session
      }
      firstSave = false;
      dirty = false;
      const row = await W.saveDocument(doc.id, patch, { base: doc.updated_at, force });
      doc = { ...doc, ...row }; lastSavedAt = row.updated_at;
      if (manual || Date.now() - lastVersionAt > VERSION_EVERY) { lastVersionAt = Date.now(); W.saveVersion(doc).catch(() => {}); }
      if (manual) toast(t('w3.doc.savedVersion'), 'ok', 1500);
      failed = false; status(dirty ? 'dirty' : 'saved'); crumb();
    } catch (e) {
      dirty = true;
      if (e.code === 'conflict') { status('conflict'); onConflict(); } else { failed = true; status('error'); if (manual) toastError(e); saveTimer = setTimeout(() => save(), 8000); }
    } finally { saving = false; }
  }
  async function onConflict() {
    if (conflictOpen) return; conflictOpen = true;
    const v = await modal({
      title: t('w3.doc.conflictTitle'), size: 'sm', body: html`<p class="af-muted">${t('w3.doc.conflictText')}</p>`,
      actions: [{ label: t('w3.doc.conflictLoad'), value: 'load' }, { label: t('w3.doc.conflictKeep'), primary: true, value: 'keep' }],
    });
    conflictOpen = false;
    if (v === 'load') {
      const fresh = await W.getDocument(doc.id).catch(() => null);
      if (fresh) { doc = fresh; titleEl.value = doc.title || ''; body.innerHTML = sanitizeHtml(doc.content_html) || '<p><br></p>'; dirty = false; lastSavedAt = doc.updated_at; autosize(); foot(); status('saved'); }
    } else if (v === 'keep') {
      const fresh = await W.getDocument(doc.id).catch(() => null);
      if (fresh) await W.saveVersion(fresh).catch(() => {}); // their version stays in the history
      dirty = true; save({ force: true });
    } else { status('conflict'); }
  }

  // ------------------------------------------------ editor behaviour
  titleEl.addEventListener('input', () => { autosize(); markDirty(); });
  titleEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); body.focus(); placeCaret(body.firstElementChild || body, true); } });
  body.addEventListener('input', markDirty);

  const blockOf = (node) => {
    let n = node?.nodeType === 3 ? node.parentNode : node;
    while (n && n !== body) { if (n.parentNode === body || ['LI', 'TD', 'TH'].includes(n.tagName)) return n; n = n.parentNode; }
    return null;
  };
  const inside = (sel) => { const s = getSelection(); const n = s?.anchorNode; const e = n?.nodeType === 3 ? n.parentNode : n; return e && body.contains(e) ? e.closest(sel) : null; };
  function placeCaret(node, start = false) {
    const r = document.createRange(); r.selectNodeContents(node); r.collapse(start);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  }
  let saved = null;
  const keepSel = () => { const s = getSelection(); if (s.rangeCount && body.contains(s.anchorNode)) saved = s.getRangeAt(0).cloneRange(); };
  const restoreSel = () => { if (!saved) { body.focus(); return; } body.focus(); const s = getSelection(); s.removeAllRanges(); s.addRange(saved); };
  const exec = (cmd, val = null) => { body.focus(); document.execCommand(cmd, false, val); markDirty(); syncToolbar(); };

  function setBlock(tag) {
    const cur = inside('h1,h2,h3,blockquote,pre');
    const target = cur && cur.tagName.toLowerCase() === tag ? 'p' : tag;
    exec('formatBlock', `<${target}>`);
  }
  function toggleChecklist() {
    const ul = inside('ul');
    if (ul && ul.hasAttribute('data-checklist')) { ul.removeAttribute('data-checklist'); $$('li', ul).forEach((li) => li.removeAttribute('data-checked')); markDirty(); syncToolbar(); return; }
    if (!ul) document.execCommand('insertUnorderedList');
    const list = inside('ul');
    if (list) { list.setAttribute('data-checklist', ''); $$(':scope > li', list).forEach((li) => { if (!li.hasAttribute('data-checked')) li.setAttribute('data-checked', 'false'); }); }
    markDirty(); syncToolbar();
  }
  function insertTable() {
    const cell = '<td><br></td>';
    exec('insertHTML', `<table><thead><tr><th><br></th><th><br></th><th><br></th></tr></thead><tbody><tr>${cell.repeat(3)}</tr><tr>${cell.repeat(3)}</tr></tbody></table><p><br></p>`);
  }
  function tableCmd(cmd) {
    const cell = inside('td,th'); const table = cell?.closest('table'); if (!table) return;
    const row = cell.parentNode; const idx = Array.from(row.children).indexOf(cell);
    if (cmd === 'row') { const tr = document.createElement('tr'); for (let i = 0; i < row.children.length; i++) { const td = document.createElement('td'); td.innerHTML = '<br>'; tr.appendChild(td); } (row.closest('tbody') ? row.after(tr) : (table.tBodies[0] || table.appendChild(document.createElement('tbody'))).prepend(tr)); placeCaret(tr.children[Math.min(idx, tr.children.length - 1)], true); }
    if (cmd === 'col') { $$('tr', table).forEach((tr) => { const c = document.createElement(tr.parentNode.tagName === 'THEAD' ? 'th' : 'td'); c.innerHTML = '<br>'; tr.children[idx] ? tr.children[idx].after(c) : tr.appendChild(c); }); }
    if (cmd === 'delrow') { if ($$('tr', table).length <= 1) table.remove(); else row.remove(); }
    if (cmd === 'delcol') { if (row.children.length <= 1) table.remove(); else $$('tr', table).forEach((tr) => tr.children[idx]?.remove()); }
    if (cmd === 'deltable') table.remove();
    markDirty(); syncToolbar();
  }
  function inlineCode() {
    const s = getSelection(); const txt = s.toString();
    if (inside('code') && !inside('pre')) { const c = inside('code'); c.replaceWith(document.createTextNode(c.textContent)); markDirty(); return; }
    exec('insertHTML', `<code>${(txt || '\u200b').replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]))}</code>&#8203;`);
  }
  async function makeLink() {
    keepSel();
    const cur = inside('a');
    const url = await nameDialog(t('w3.doc.linkTitle'), cur?.getAttribute('href') || 'https://', { label: t('w3.doc.linkLabel'), max: 2000, okLabel: t('common.apply') });
    restoreSel();
    if (url === null || url === undefined) return;
    const href = safeHref(url);
    if (!href) { toast(t('w3.doc.linkBad'), 'err'); return; }
    if (cur) { cur.setAttribute('href', href); markDirty(); return; }
    if (getSelection().isCollapsed) exec('insertHTML', `<a href="${href.replace(/"/g, '&quot;')}">${href.replace(/[&<>]/g, '')}</a>&nbsp;`);
    else exec('createLink', href);
  }

  const CMDS = {
    bold: () => exec('bold'), italic: () => exec('italic'), underline: () => exec('underline'), strike: () => exec('strikeThrough'),
    code: inlineCode, link: makeLink, ul: () => exec('insertUnorderedList'), ol: () => exec('insertOrderedList'), check: toggleChecklist,
    quote: () => setBlock('blockquote'), table: insertTable, hr: () => exec('insertHTML', '<hr><p><br></p>'), undo: () => exec('undo'), redo: () => exec('redo'),
  };
  $$('[data-cmd]', el).forEach((b) => {
    b.addEventListener('mousedown', (e) => e.preventDefault()); // keep the selection in the text
    b.addEventListener('click', () => CMDS[b.dataset.cmd]?.());
  });
  $$('[data-tcmd]', el).forEach((b) => { b.addEventListener('mousedown', (e) => e.preventDefault()); b.addEventListener('click', () => tableCmd(b.dataset.tcmd)); });
  $('[data-block]', el).addEventListener('change', (e) => { restoreSel(); exec('formatBlock', `<${e.target.value}>`); });
  $('[data-block]', el).addEventListener('mousedown', keepSel);

  function syncToolbar() {
    const blk = inside('h1,h2,h3,blockquote,pre');
    $('[data-block]', el).value = blk ? blk.tagName.toLowerCase() : 'p';
    const st = (c) => { try { return document.queryCommandState(c); } catch (_) { return false; } };
    const on = { bold: st('bold'), italic: st('italic'), underline: st('underline'), strike: st('strikeThrough'), code: !!inside('code'), link: !!inside('a'),
      ul: !!inside('ul:not([data-checklist])'), ol: !!inside('ol'), check: !!inside('ul[data-checklist]'), quote: !!inside('blockquote') };
    $$('[data-cmd]', el).forEach((b) => b.classList.toggle('is-on', !!on[b.dataset.cmd]));
    $('[data-tabletools]', el).hidden = !inside('td,th');
  }
  const onSel = () => { if (body.contains(getSelection()?.anchorNode)) { syncToolbar(); keepSel(); } };
  document.addEventListener('selectionchange', onSel);

  // Markdown-style shortcuts at the start of a block
  body.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'ы')) { e.preventDefault(); save({ manual: true }); return; }
    const s = getSelection(); if (!s.rangeCount) return;
    if (e.key === ' ' && s.isCollapsed) {
      const blk = blockOf(s.anchorNode); if (!blk || blk.tagName === 'PRE' || blk.tagName === 'TD' || blk.tagName === 'TH') return;
      const r = document.createRange(); r.setStart(blk, 0); r.setEnd(s.anchorNode, s.anchorOffset);
      const before = r.toString();
      const map = { '#': ['block', 'h1'], '##': ['block', 'h2'], '###': ['block', 'h3'], '>': ['block', 'blockquote'], '```': ['block', 'pre'], '-': ['ul'], '*': ['ul'], '1.': ['ol'], '[]': ['check'], '[ ]': ['check'] };
      const hit = map[before];
      if (!hit || blk.tagName === 'LI' && hit[0] !== 'check') return;
      e.preventDefault();
      s.removeAllRanges(); s.addRange(r); document.execCommand('delete');
      if (hit[0] === 'block') exec('formatBlock', `<${hit[1]}>`);
      else if (hit[0] === 'ul') exec('insertUnorderedList');
      else if (hit[0] === 'ol') exec('insertOrderedList');
      else toggleChecklist();
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      const pre = inside('pre');
      if (pre) {
        e.preventDefault();
        const txt = pre.textContent;
        if (txt.endsWith('\n\n') || (txt.endsWith('\n') && s.anchorOffset >= (s.anchorNode.nodeValue || '').length)) {
          pre.textContent = txt.replace(/\n+$/, '');
          const p = document.createElement('p'); p.innerHTML = '<br>'; pre.after(p); placeCaret(p, true);
        } else document.execCommand('insertText', false, '\n');
        markDirty(); return;
      }
      const blk = blockOf(s.anchorNode);
      if (blk && blk.parentNode === body && blk.tagName === 'P' && blk.textContent.trim() === '---') {
        e.preventDefault(); blk.innerHTML = ''; const hr = document.createElement('hr'); const p = document.createElement('p'); p.innerHTML = '<br>';
        blk.replaceWith(hr); hr.after(p); placeCaret(p, true); markDirty(); return;
      }
      setTimeout(() => { const li = inside('ul[data-checklist] > li'); if (li && !li.textContent.trim()) li.setAttribute('data-checked', 'false'); }, 0);
    }
    if (e.key === 'Tab') {
      const cell = inside('td,th');
      if (cell) {
        e.preventDefault();
        const cells = $$('td,th', cell.closest('table')); const i = cells.indexOf(cell);
        const next = cells[i + (e.shiftKey ? -1 : 1)];
        if (next) placeCaret(next); else if (!e.shiftKey) { tableCmd('row'); }
        return;
      }
      if (inside('li')) { e.preventDefault(); exec(e.shiftKey ? 'outdent' : 'indent'); }
    }
  });
  // checklist: click on the box toggles the item
  body.addEventListener('click', (e) => {
    const li = e.target.closest('ul[data-checklist] > li'); if (!li) return;
    const r = li.getBoundingClientRect();
    if (e.clientX - r.left < 26) { li.setAttribute('data-checked', li.getAttribute('data-checked') === 'true' ? 'false' : 'true'); markDirty(); }
  });
  // links inside the editor open with Ctrl/⌘ click
  body.addEventListener('click', (e) => {
    const a = e.target.closest('a[href]'); if (!a || !(e.ctrlKey || e.metaKey)) return;
    e.preventDefault(); const href = safeHref(a.getAttribute('href')); if (!href) return;
    if (href.startsWith('#/')) navigate(href.slice(1)); else window.open(href, '_blank', 'noopener,noreferrer');
  });
  // paste: only clean markup
  body.addEventListener('paste', (e) => {
    const cd = e.clipboardData; if (!cd) return;
    e.preventDefault();
    const h = cd.getData('text/html');
    if (h && !inside('pre')) { document.execCommand('insertHTML', false, sanitizeHtml(h)); }
    else document.execCommand('insertText', false, cd.getData('text/plain'));
    markDirty();
  });
  body.addEventListener('drop', (e) => { if (e.dataTransfer?.files?.length) { e.preventDefault(); toast(t('w3.doc.dropFiles'), 'info', 3500); } });

  // ------------------------------------------------ header actions
  $('[data-fav]', el).addEventListener('click', async () => { const on = await toggleFav('document', doc.id); if (on !== null) { if (on) favs.add('document:' + doc.id); else favs.delete('document:' + doc.id); paintFav(); } });
  $('[data-history]', el).addEventListener('click', () => openHistory());
  $('[data-more]', el).addEventListener('click', (e) => contextMenu(e.currentTarget, [
    { label: t('w3.doc.saveNow'), icon: 'check', onClick: () => save({ manual: true }) },
    { label: t('w3.c.move'), icon: 'projects', onClick: moveDoc },
    { label: t('w3.c.duplicate'), icon: 'copy', onClick: async () => { await save(); try { const d = await W.duplicateDocument(doc.id, t('w3.doc.copySuffix')); navigate('/documents/' + d.id); } catch (err) { toastError(err); } } },
    { label: t('w3.doc.addTask'), icon: 'wx:tasks', onClick: addTask },
    'sep',
    { label: t('w3.doc.exportMd'), icon: 'download', onClick: () => exportAs('md') },
    { label: t('w3.doc.exportHtml'), icon: 'download', onClick: () => exportAs('html') },
    'sep',
    { label: t('w3.c.trash'), icon: 'trash', danger: true, onClick: trashDoc },
  ]));

  async function moveDoc() {
    const r = await moveDialog({ projectId: doc.project_id, folderId: doc.folder_id }); if (!r) return;
    try {
      const row = await W.updateDocument(doc.id, { project_id: r.projectId, folder_id: r.folderId });
      doc = { ...doc, ...row }; project = doc.project_id ? await W.getProject(doc.project_id) : null;
      folders = await W.listFolders().catch(() => folders); paintPath(); toast(t('w3.c.moved'), 'ok', 1500);
    } catch (e) { toastError(e); }
  }
  async function trashDoc() {
    if (!(await confirmDialog(t('w3.c.trash'), t('w3.doc.trashText'), { danger: true, okLabel: t('w3.c.trash') }))) return;
    clearTimeout(saveTimer); dirty = false;
    try { await W.trash('document', doc.id); toast(t('w3.c.trashed'), 'ok', 2500); navigate(project ? `/projects/${project.id}?tab=documents` : '/documents'); } catch (e) { toastError(e); }
  }
  function exportAs(kind) {
    const clean = sanitizeHtml(body.innerHTML); const title = titleEl.value.trim() || t('w3.c.untitled');
    const content = kind === 'md' ? `# ${title}\n\n` + htmlToMarkdown(clean)
      : `<!doctype html><html lang="${document.documentElement.lang}"><head><meta charset="utf-8"><title>${title.replace(/[<>&]/g, '')}</title></head><body><h1>${title.replace(/[<>&]/g, '')}</h1>${clean}</body></html>`;
    const blob = new Blob([content], { type: kind === 'md' ? 'text/markdown' : 'text/html' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = (title.replace(/[^\p{L}\p{N}\s._-]+/gu, '').trim().slice(0, 80) || 'document') + '.' + kind;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  async function openHistory() {
    await save();
    let list = [];
    try { list = await W.listVersions(doc.id); } catch (e) { toastError(e); return; }
    const box = document.createElement('div');
    box.className = 'ws-hist';
    box.innerHTML = String(list.length ? html`<div class="ws-hist__list" role="listbox" aria-label="${t('w3.doc.history')}">${list.map((v, i) => html`<button type="button" role="option" class="ws-hist__i ${i === 0 ? 'is-on' : ''}" data-v="${v.id}"><b>${fmtDateTime(v.created_at)}</b><small>${v.title || t('w3.c.untitled')} · ${t('w3.doc.words', { n: v.word_count })}</small></button>`)}</div>
      <div class="ws-hist__view"><div class="ws-doc__body ws-doc__body--ro" data-prev></div></div>` : html`<p class="wxo-note">${t('w3.doc.noHistory')}</p>`);
    let current = list[0]?.id || null;
    const show = async (id) => {
      current = id; $$('[data-v]', box).forEach((b) => b.classList.toggle('is-on', +b.dataset.v === +id));
      const v = await W.getVersion(id).catch(() => null);
      const p = $('[data-prev]', box); if (p) p.innerHTML = v ? sanitizeHtml(v.content_html) : '';
    };
    $$('[data-v]', box).forEach((b) => b.addEventListener('click', () => show(b.dataset.v)));
    if (current) show(current);
    const res = await modal({ title: t('w3.doc.history'), body: box, size: 'xl', actions: list.length ? [{ label: t('common.close'), value: null }, { label: t('w3.doc.restoreVersion'), primary: true, onClick: (_, close) => { close(current); return false; } }] : [] });
    if (!res) return;
    const v = await W.getVersion(res).catch(() => null); if (!v) return;
    await W.saveVersion({ ...doc, title: titleEl.value, content_html: sanitizeHtml(body.innerHTML) }).catch(() => {});
    titleEl.value = v.title || ''; body.innerHTML = sanitizeHtml(v.content_html) || '<p><br></p>'; autosize();
    dirty = true; await save(); toast(t('w3.doc.restored'), 'ok', 2000);
  }

  // ------------------------------------------------ linked tasks
  async function paintTasks() {
    const box = $('[data-tasks]', el); if (!box) return;
    let tasks = [];
    try { tasks = sortItems(await W.listTasks({ documentId: doc.id }), 'due'); } catch (_) { box.innerHTML = ''; return; }
    box.innerHTML = String(html`<header><h3>${t('w3.doc.tasks')}</h3><button type="button" class="af-link" data-add-task>${icon('plus')} ${t('w3.c.newTask')}</button></header>
      ${tasks.length ? html`<ul class="ws-tlist">${tasks.map((x) => html`<li class="${x.status === 'done' ? 'is-done' : ''}">
        <label class="wxo-check"><input type="checkbox" data-done="${x.id}" ${x.status === 'done' ? 'checked' : ''} /><span>${x.title}</span></label>
        ${priorityPill(x.priority)}${x.due_date ? html`<time class="ws-due ws-due--${dueState(x) || 'none'}">${fmtDate(localDay(x.due_date), { day: 'numeric', month: 'short' })}</time>` : ''}
        <a class="af-link" href="#/tasks?open=${x.id}">${t('w3.c.open')}</a></li>`)}</ul>` : html`<p class="wxo-note wxo-note--small">${t('w3.doc.noTasks')}</p>`}`);
    $('[data-add-task]', box).addEventListener('click', addTask);
    $$('[data-done]', box).forEach((c) => c.addEventListener('change', async () => { try { await W.updateTask(c.dataset.done, { status: c.checked ? 'done' : 'todo' }); paintTasks(); } catch (e) { toastError(e); } }));
  }
  async function addTask() {
    const r = await taskDialog(null, { project_id: doc.project_id, document_id: doc.id });
    if (r && !r.deleted) { toast(t('w3.tk.created'), 'ok', 1500); paintTasks(); }
  }
  paintTasks();

  // ------------------------------------------------ leaving the page
  const beforeUnload = (e) => { if (dirty) { save(); e.preventDefault(); e.returnValue = ''; } };
  const onHide = () => { if (document.visibilityState === 'hidden' && dirty) save(); };
  window.addEventListener('beforeunload', beforeUnload);
  document.addEventListener('visibilitychange', onHide);
  return () => {
    if (dirty) save();
    clearInterval(statusTick);
    document.removeEventListener('selectionchange', onSel);
    window.removeEventListener('beforeunload', beforeUnload);
    document.removeEventListener('visibilitychange', onHide);
  };
}
