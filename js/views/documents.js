// =====================================================================
// AF STUDIO 2A — Документы (#/documents)
// The user's documents from the files table (PDF, Word, text, briefs) — the same rows as «Файлы»,
// filtered to documents, with upload and creation through AF AI (document mode).
// =====================================================================
import { t } from '../core/i18n.js';
import { html, icon, toast, errorState, skeleton, projectNo, $, $$ } from '../core/ui.js';
import { listFiles, listProjects, uploadFile } from '../core/api.js';
import { fileRow, bindFileRows } from './project-detail.js';
import { runCreate } from '../app/shell.js';
import { wxIcon } from '../core/wx-icons.js';

const DOC_MIME = ['application/pdf', 'text/plain', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
export const isDocument = (f) => !!f && (DOC_MIME.includes(f.mime) || f.kind === 'brief');
const TABS = ['all', 'pdf', 'word', 'text'];
const tabOf = (f) => (f.mime === 'application/pdf' ? 'pdf' : f.mime === 'text/plain' ? 'text' : /word/.test(f.mime || '') ? 'word' : 'all');

export async function render(el) {
  let tab = 'all'; let query = '';
  el.innerHTML = String(html`
    <header class="af-page-head wx-page-head">
      <div><h2>${t('nav.documents')}</h2><p>${t('wx.docs.sub')}</p></div>
      <div class="af-row">
        <button type="button" class="wx-btn" data-ai-doc>${wxIcon('doc')}<span>${t('wx.docs.createAi')}</span></button>
        <label class="wx-btn wx-btn--primary">${icon('upload')}<span>${t('common.upload')}</span><input type="file" multiple hidden accept=".pdf,.txt,.doc,.docx" data-up /></label>
      </div>
    </header>
    <div class="wx-toolbar">
      <div class="af-chips" data-tabs></div>
      <label class="wx-filter">${icon('search')}<input type="search" placeholder="${t('wx.docs.filter')}" aria-label="${t('wx.docs.filter')}" data-q /></label>
    </div>
    <div class="wx-panel" data-list>${skeleton(4, 'af-skel-row')}</div>`);
  $('[data-ai-doc]', el).addEventListener('click', () => runCreate('document'));

  let files = []; let pmap = {};
  async function load() {
    try {
      const [all, projects] = await Promise.all([listFiles(), listProjects()]);
      files = all.filter(isDocument);
      pmap = Object.fromEntries(projects.map((p) => [p.id, projectNo(p.number) + ' · ' + p.title]));
    } catch { if (el.isConnected) $('[data-list]', el).innerHTML = String(errorState()); return; }
    if (!el.isConnected) return;
    paint();
  }
  function paint() {
    const present = TABS.filter((k) => k === 'all' || files.some((f) => tabOf(f) === k));
    if (!present.includes(tab)) tab = 'all';
    $('[data-tabs]', el).innerHTML = String(html`${present.map((k) => html`<button type="button" class="af-chip ${tab === k ? 'is-on' : ''}" data-tab="${k}" aria-pressed="${tab === k}">${t('wx.docs.tab.' + k)}${k === 'all' ? ` · ${files.length}` : ''}</button>`)}`);
    $$('[data-tab]', el).forEach((b) => b.addEventListener('click', () => { tab = b.dataset.tab; paint(); }));
    const s = query.trim().toLowerCase();
    const list = files.filter((f) => (tab === 'all' || tabOf(f) === tab) && (!s || f.name.toLowerCase().includes(s)));
    const box = $('[data-list]', el);
    if (!files.length) {
      box.innerHTML = String(html`<div class="wxo-empty">${wxIcon('doc')}<b>${t('wx.docs.empty')}</b><p>${t('wx.docs.emptyText')}</p>
        <div class="af-row"><button type="button" class="wx-btn" data-ai-doc2>${t('wx.docs.createAi')}</button><button type="button" class="wx-btn wx-btn--primary" data-up2>${t('common.upload')}</button></div></div>`);
      $('[data-ai-doc2]', box).addEventListener('click', () => runCreate('document'));
      $('[data-up2]', box).addEventListener('click', () => $('[data-up]', el).click());
      return;
    }
    box.innerHTML = list.length
      ? String(html`<div class="pr-files">${list.map((f) => fileRow(f, '', { showProject: f.project_id ? pmap[f.project_id] : t('files.noProject') }))}</div>`)
      : String(html`<p class="wxo-note">${t('wx.docs.nothing')}</p>`);
    bindFileRows(el, list, load);
  }
  $('[data-q]', el).addEventListener('input', (e) => { query = e.target.value; paint(); });

  const input = $('[data-up]', el); const lbl = input.closest('label');
  input.addEventListener('change', async () => {
    const list = Array.from(input.files || []); input.value = '';
    if (!list.length) return;
    lbl.classList.add('is-busy'); lbl.setAttribute('aria-busy', 'true');
    let ok = 0;
    for (const f of list) {
      try { await uploadFile(f, { folder: 'general', kind: f.type === 'application/pdf' ? 'brief' : 'material' }); ok++; }
      catch (err) { toast(`${f.name}: ${t(err.i18n || 'errors.generic', { mb: err.mb })}`, 'err', 6000); }
    }
    lbl.classList.remove('is-busy'); lbl.removeAttribute('aria-busy');
    if (ok) toast(t('wx.create.uploaded', { n: ok }), 'ok', 2000);
    load();
  });
  await load();
  return undefined;
}
