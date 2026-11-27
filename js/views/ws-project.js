// =====================================================================
// AF STUDIO Phase 3 — project page (#/projects/:id): Overview · Documents · Files · Tasks · Activity.
// Old links #/projects/<id> of studio orders (notifications, e-mails) keep working: when the id is not
// a workspace project, the order page (views/project-detail.js) is shown instead.
// =====================================================================
import { t } from '../core/i18n.js';
import { html, icon, fmtRelative, fmtDate, fmtSize, confirmDialog, toast, skeleton, emptyState, $, $$ } from '../core/ui.js';
import { navigate } from '../core/router.js';
import * as W from '../core/ws-api.js';
import { progress, upcoming, dueState, localDay } from '../core/ws-model.js';
import { wxIcon } from '../core/wx-icons.js';
import { mountExplorer } from '../components/ws-explorer.js';
import { mountTasks } from './ws-tasks.js';
import { activityFeed, activityGroups } from '../components/ws-activity.js';
import { projectDialog, projectBadge, priorityPill, fileBadge, typeIcon, contextMenu, toggleFav, uploadMany, toastError, errorNote, taskDialog } from '../components/ws-ui.js';

const TABS = ['overview', 'documents', 'files', 'tasks', 'activity'];

export async function render(el, ctx) {
  const { params, query = {} } = ctx;
  el.innerHTML = String(skeleton(1, 'af-skel-card'));
  let p;
  try { p = await W.getProject(params.id); }
  catch (e) { if (e.code !== 'not_installed') { el.innerHTML = String(errorNote(e)); return undefined; } p = null; }
  if (!el.isConnected) return undefined;
  if (!p) { const legacy = await import('./project-detail.js'); return legacy.render(el, ctx); } // a studio order
  if (p.deleted_at) {
    el.innerHTML = String(emptyState(t('w3.pd.inTrash'), t('w3.pd.inTrashText'), html`<button type="button" class="wx-btn wx-btn--primary" data-restore>${t('w3.c.restore')}</button>`));
    $('[data-restore]', el).addEventListener('click', async () => { try { await W.restore('project', p.id); navigate('/projects/' + p.id); } catch (e) { toastError(e); } });
    return undefined;
  }
  W.touch('project', p.id);
  let tab = TABS.includes(query.tab) ? query.tab : 'overview';
  let favs = await W.favorites().catch(() => new Set());
  let cover = '';
  let sub = null; // mounted explorer / tasks of the current tab

  el.innerHTML = String(html`<div class="ws-proj">
    <div class="ws-proj__cover" data-cover hidden></div>
    <header class="ws-proj__head">
      <span data-badge></span>
      <div class="ws-proj__title"><h2 data-title></h2><p data-desc></p></div>
      <div class="ws-proj__acts">
        <button type="button" class="wx-icon ws-star" data-fav></button>
        <button type="button" class="wx-btn" data-edit>${icon('builder')}<span>${t('w3.c.edit')}</span></button>
        <button type="button" class="wx-icon" data-more aria-label="${t('w3.c.more')}">${icon('more')}</button>
      </div>
    </header>
    <div class="ws-banner" data-archived hidden>${icon('layers')}<span>${t('w3.pd.archivedNote')}</span><button type="button" class="wx-btn" data-unarchive>${t('w3.c.unarchive')}</button></div>
    <nav class="af-tabs ws-tabs" role="tablist" aria-label="${t('w3.pd.sections')}">${TABS.map((k) => html`<button type="button" role="tab" data-tab="${k}">${t('w3.pd.tab.' + k)}<em class="ws-tabs__n" data-n="${k}"></em></button>`)}</nav>
    <section data-pane></section>
  </div>`);
  const pane = $('[data-pane]', el);

  async function paintHead() {
    $('[data-badge]', el).innerHTML = String(projectBadge(p, 'ws-pico--lg'));
    $('[data-title]', el).textContent = p.title;
    $('[data-desc]', el).textContent = p.description || '';
    $('[data-desc]', el).hidden = !p.description;
    $('[data-archived]', el).hidden = p.status !== 'archived';
    const on = favs.has('project:' + p.id); const fb = $('[data-fav]', el);
    fb.classList.toggle('is-on', on); fb.setAttribute('aria-pressed', String(on)); fb.innerHTML = String(wxIcon(on ? 'starFill' : 'star'));
    fb.setAttribute('aria-label', t(on ? 'w3.c.unfav' : 'w3.c.fav')); fb.title = t(on ? 'w3.c.unfav' : 'w3.c.fav');
    window.dispatchEvent(new CustomEvent('af:crumb', { detail: { label: p.title } }));
    cover = p.cover_path ? (await W.coverUrls([p]).catch(() => ({})))[p.cover_path] || '' : '';
    const cv = $('[data-cover]', el); if (!cv) return;
    cv.hidden = !cover; cv.innerHTML = '';
    if (cover) { const img = new Image(); img.alt = ''; img.src = cover; cv.appendChild(img); }
  }

  async function paintCounts() {
    const s = await W.snapshot({ projects: false, documents: true, files: true, tasks: true }).catch(() => null);
    if (!s || !el.isConnected) return;
    const n = { documents: (s.documents || []).filter((d) => d.project_id === p.id).length, files: (s.files || []).filter((f) => f.project_id === p.id).length, tasks: (s.tasks || []).filter((x) => x.project_id === p.id && x.status !== 'done').length };
    Object.entries(n).forEach(([k, v]) => { const e = $(`[data-n="${k}"]`, el); if (e) e.textContent = v ? String(v) : ''; });
  }

  function open(k, extra = {}) {
    tab = k;
    sub?.destroy?.(); sub = null;
    $$('[data-tab]', el).forEach((b) => { const on = b.dataset.tab === k; b.classList.toggle('is-on', on); b.setAttribute('aria-selected', String(on)); });
    const qs = new URLSearchParams(); if (k !== 'overview') qs.set('tab', k); if (extra.f) qs.set('f', extra.f);
    history.replaceState(null, '', `#/projects/${p.id}${qs.toString() ? '?' + qs : ''}`);
    pane.innerHTML = '';
    const box = document.createElement('div'); pane.appendChild(box);
    if (k === 'overview') return paintOverview(box);
    if (k === 'documents' || k === 'files') {
      sub = mountExplorer(box, {
        kind: k, projectId: p.id, folderId: extra.f || null, openId: extra.open || null,
        onFolder: (fid) => { const q2 = new URLSearchParams({ tab: k }); if (fid) q2.set('f', fid); history.replaceState(null, '', `#/projects/${p.id}?${q2}`); },
      });
      return undefined;
    }
    if (k === 'tasks') { sub = mountTasks(box, { projectId: p.id }); return undefined; }
    return paintActivity(box);
  }
  $$('[data-tab]', el).forEach((b) => b.addEventListener('click', () => open(b.dataset.tab)));

  // ------------------------------------------------ overview tab
  async function paintOverview(box) {
    box.innerHTML = String(html`<div class="ws-pov">
      <div class="ws-pov__main">
        <section class="wxo-sec"><header class="wxo-sec__head"><h3>${t('w3.pd.quick')}</h3></header>
          <div class="ws-quickacts">
            <button type="button" class="wxo-act" data-q="doc"><span class="wxo-act__ico">${wxIcon('doc')}</span><span class="wxo-act__txt"><b>${t('w3.c.newDoc')}</b><small>${t('w3.pd.quickDoc')}</small></span></button>
            <label class="wxo-act"><span class="wxo-act__ico">${icon('upload')}</span><span class="wxo-act__txt"><b>${t('w3.c.upload')}</b><small>${t('w3.pd.quickUpload')}</small></span><input type="file" multiple hidden data-up /></label>
            <button type="button" class="wxo-act" data-q="task"><span class="wxo-act__ico">${wxIcon('tasks')}</span><span class="wxo-act__txt"><b>${t('w3.c.newTask')}</b><small>${t('w3.pd.quickTask')}</small></span></button>
          </div></section>
        <section class="wxo-sec"><header class="wxo-sec__head"><h3>${t('w3.pd.recentDocs')}</h3><button type="button" class="af-link" data-go="documents">${t('w3.c.viewAll')} →</button></header><div data-docs>${skeleton(2, 'af-skel-row')}</div></section>
        <section class="wxo-sec"><header class="wxo-sec__head"><h3>${t('w3.pd.recentFiles')}</h3><button type="button" class="af-link" data-go="files">${t('w3.c.viewAll')} →</button></header><div data-files>${skeleton(2, 'af-skel-row')}</div></section>
      </div>
      <aside class="ws-pov__rail">
        <section class="wxo-sec"><header class="wxo-sec__head"><h3>${t('w3.pd.progress')}</h3></header><div data-progress></div></section>
        <section class="wxo-sec"><header class="wxo-sec__head"><h3>${t('w3.pd.deadlines')}</h3><button type="button" class="af-link" data-go="tasks">${t('w3.c.viewAll')} →</button></header><div data-due></div></section>
        <section class="wxo-sec wxo-activity"><header class="wxo-sec__head"><h3>${t('w3.pd.tab.activity')}</h3><button type="button" class="af-link" data-go="activity">${t('w3.c.viewAll')} →</button></header><ol class="wxo-feed" data-act><li class="af-skel af-skel-row"></li></ol></section>
      </aside></div>`);
    $$('[data-go]', box).forEach((b) => b.addEventListener('click', () => open(b.dataset.go)));
    $('[data-q="doc"]', box).addEventListener('click', async () => { try { const d = await W.createDocument({ projectId: p.id }); navigate('/documents/' + d.id); } catch (e) { toastError(e); } });
    $('[data-q="task"]', box).addEventListener('click', async () => { const r = await taskDialog(null, { project_id: p.id }); if (r && !r.deleted) { toast(t('w3.tk.created'), 'ok', 1400); paintOverview(box); paintCounts(); } });
    const up = $('[data-up]', box);
    up.addEventListener('change', async () => { const files = Array.from(up.files || []); up.value = ''; const rows = await uploadMany(files, { projectId: p.id }); if (rows.length) { toast(t('w3.fl.uploaded', { n: rows.length }), 'ok', 2000); paintOverview(box); paintCounts(); } });

    const [docs, files, tasks, act] = await Promise.all([
      W.listDocuments({ projectId: p.id, limit: 6 }).catch(() => null), W.listFiles({ projectId: p.id, limit: 6 }).catch(() => null),
      W.listTasks({ projectId: p.id }).catch(() => null), W.listActivity({ projectId: p.id, limit: 8 }).catch(() => null),
    ]);
    if (!box.isConnected) return;
    $('[data-docs]', box).innerHTML = String(docs?.length ? html`<div class="ws-list">${docs.slice(0, 5).map((d) => html`<a class="ws-row" href="#/documents/${d.id}"><span class="ws-row__main"><span class="ws-row__ico">${typeIcon('document')}</span><span class="ws-row__txt"><b>${d.title || t('w3.c.untitled')}</b><small>${t('w3.doc.words', { n: d.word_count })}</small></span></span><time class="ws-row__meta">${fmtRelative(d.updated_at)}</time></a>`)}</div>`
      : html`<p class="wxo-note">${docs ? t('w3.pd.noDocs') : t('w3.c.loadError')}</p>`);
    $('[data-files]', box).innerHTML = String(files?.length ? html`<div class="ws-list">${files.slice(0, 5).map((f) => html`<a class="ws-row" href="#/projects/${p.id}?tab=files&open=${f.id}" data-open-file="${f.id}"><span class="ws-row__main"><span class="ws-row__ico ws-row__ico--file">${fileBadge(f)}</span><span class="ws-row__txt"><b>${f.name}</b><small>${fmtSize(f.size)}</small></span></span><time class="ws-row__meta">${fmtRelative(f.created_at)}</time></a>`)}</div>`
      : html`<p class="wxo-note">${files ? t('w3.pd.noFiles') : t('w3.c.loadError')}</p>`);
    $$('[data-open-file]', box).forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); open('files', { open: a.dataset.openFile }); }));
    const pr = progress(tasks || []);
    $('[data-progress]', box).innerHTML = String(tasks ? html`<div class="ws-progress"><div class="ws-progress__bar"><i style="--p:${pr.pct}%"></i></div>
        <p><b class="af-num">${pr.pct}%</b> · ${t('w3.pd.doneOf', { done: pr.done, all: pr.all })}</p>
        <dl class="ws-progress__st">${['todo', 'in_progress', 'in_review', 'done'].map((s) => html`<div><dt><span class="ws-st ws-st--${s}"><i></i>${t('w3.tk.st.' + s)}</span></dt><dd class="af-num">${(tasks || []).filter((x) => x.status === s).length}</dd></div>`)}</dl></div>`
      : html`<p class="wxo-note">${t('w3.c.loadError')}</p>`);
    const due = upcoming(tasks || [], 30).slice(0, 5);
    $('[data-due]', box).innerHTML = String(due.length ? html`<div class="ws-list">${due.map((x) => html`<a class="ws-row" href="#/tasks?open=${x.id}"><span class="ws-row__main">${priorityPill(x.priority)}<span class="ws-row__txt"><b>${x.title}</b></span></span><time class="ws-due ws-due--${dueState(x)}">${fmtDate(localDay(x.due_date), { day: 'numeric', month: 'short' })}</time></a>`)}</div>`
      : html`<p class="wxo-note">${t('w3.pd.noDeadlines')}</p>`);
    $('[data-act]', box).innerHTML = String(act?.length ? activityFeed(act) : html`<li class="wxo-note">${t('w3.c.noActivity')}</li>`);
  }

  async function paintActivity(box) {
    box.innerHTML = String(skeleton(3, 'af-skel-row'));
    const rows = await W.listActivity({ projectId: p.id, limit: 100 }).catch(() => null);
    if (!box.isConnected) return;
    box.innerHTML = String(rows?.length ? activityGroups(rows) : html`<p class="wxo-note">${rows ? t('w3.c.noActivity') : t('w3.c.loadError')}</p>`);
  }

  // ------------------------------------------------ header actions
  $('[data-fav]', el).addEventListener('click', async () => { const on = await toggleFav('project', p.id); if (on !== null) { favs = await W.favorites(); paintHead(); } });
  $('[data-edit]', el).addEventListener('click', async () => { const row = await projectDialog(p); if (row) { p = row; paintHead(); } });
  $('[data-unarchive]', el).addEventListener('click', () => archive(false));
  async function archive(on) { try { p = await W.archiveProject(p.id, on); toast(t(on ? 'w3.pr.archived' : 'w3.pr.unarchived'), 'ok', 1800); paintHead(); } catch (e) { toastError(e); } }
  $('[data-more]', el).addEventListener('click', (e) => contextMenu(e.currentTarget, [
    { label: t('w3.pr.edit'), icon: 'builder', onClick: () => $('[data-edit]', el).click() },
    { label: p.status === 'archived' ? t('w3.c.unarchive') : t('w3.c.archive'), icon: 'layers', onClick: () => archive(p.status !== 'archived') },
    'sep',
    { label: t('w3.pr.delete'), icon: 'trash', danger: true, onClick: async () => {
      if (!(await confirmDialog(t('w3.pr.delete'), t('w3.pr.deleteText', { name: p.title }), { danger: true, okLabel: t('w3.c.trash') }))) return;
      try { await W.trash('project', p.id); toast(t('w3.c.trashed'), 'ok', 2500); navigate('/projects'); } catch (err) { toastError(err); }
    } },
  ]));

  await paintHead();
  paintCounts();
  open(tab, { f: query.f, open: query.open });
  const off = W.onChanged((d) => { if (['document', 'file', 'task'].includes(d.type) && !d.quiet) paintCounts(); });
  return () => { sub?.destroy?.(); off(); };
}
