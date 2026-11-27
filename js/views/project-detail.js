import { t, loc } from '../core/i18n.js';
import { html, icon, md, fmtDate, fmtDateTime, fmtMoney, fmtSize, projectNo, reveal, toast, confirmDialog, modal, emptyState, errorState, skeleton, $, $$, setBusy } from '../core/ui.js';
import { supabase, signedUrl, signedUrls } from '../lib/supabase.js';
import { auth } from '../core/auth.js';
import { getProject, getServices, projectHistory, listFiles, uploadFile, deleteFile } from '../core/api.js';
import { mountChat } from '../components/chat.js';
import { mountReview } from '../components/review.js';
import { STATUSES } from './projects.js';
import { getPreferences } from '../core/preferences.js';

const TABS = ['overview', 'files', 'review', 'messages', 'history'];

export async function render(el, { params, query }) {
  el.innerHTML = String(skeleton(1, 'af-skel-card'));
  let p, services;
  try { [p, services] = await Promise.all([getProject(params.id), getServices()]); } catch { el.innerHTML = String(errorState()); return; }
  if (!p) { el.innerHTML = String(emptyState(t('errors.not_found'), '', html`<a class="af-btn af-btn--ghost" href="#/projects">${t('projects.title')}</a>`)); return; }
  const svc = services.find((s) => s.id === p.service_id);
  const defTab = getPreferences().workspace.project_default_tab; // 3.0: default tab (explicit ?tab= wins)
  let tab = TABS.includes(query.tab) ? query.tab : (TABS.includes(defTab) ? defTab : 'overview');
  let cleanup = null;
  const idx = STATUSES.indexOf(p.status);

  const nextSt = STATUSES[idx + 1];
  const e0 = p.estimate;
  el.innerHTML = String(html`
    <article class="doc">
      <header class="doc-head"><h2>${p.title}</h2></header>
      <dl class="props">
        <div><dt>${t('ws.colStatus')}</dt><dd><span class="af-pill af-pill--${p.status}">${t('status.' + p.status)}</span></dd></div>
        <div><dt>${t('pd.stage')}</dt><dd><span class="pr-stage"><span class="pr-stage__bar" aria-hidden="true"><i style="--p:${Math.round(((idx + 1) / STATUSES.length) * 100)}%"></i></span>${t('cc.stageOf', { n: idx + 1, total: STATUSES.length })}${nextSt ? html` · <span class="af-muted">${t('cc.nextStage', { status: t('status.' + nextSt) })}</span>` : ''}</span></dd></div>
        <div><dt>${t('ws.colType')}</dt><dd>${loc(svc, 'title') || '—'}</dd></div>
        <div><dt>${t('pd.number')}</dt><dd>${projectNo(p.number)}</dd></div>
        <div><dt>${t('projects.deadline')}</dt><dd>${p.deadline ? fmtDate(p.deadline) : '—'}</dd></div>
        <div><dt>${t('projects.budget')}</dt><dd>${p.budget || '—'}</dd></div>
        ${e0 ? html`<div><dt>${t('projects.estimate')}</dt><dd>${fmtMoney(e0.min, e0.currency)} – ${fmtMoney(e0.max, e0.currency)} <span class="af-muted">· ${t('calc.days', { a: e0.daysMin, b: e0.daysMax })}</span></dd></div>` : ''}
        <div><dt>${t('projects.created')}</dt><dd>${fmtDate(p.created_at)}</dd></div>
        <div><dt>${t('projects.updated')}</dt><dd>${fmtDateTime(p.updated_at)}</dd></div>
      </dl>
      <nav class="af-tabs" role="tablist">${TABS.map((k) => html`<button type="button" role="tab" data-tab="${k}" aria-selected="${k === tab}" class="${k === tab ? 'is-on' : ''}">${t('projects.tab' + k[0].toUpperCase() + k.slice(1))}</button>`)}</nav>
      <section data-pane></section>
    </article>`);
  window.dispatchEvent(new CustomEvent('af:crumb', { detail: { label: `${projectNo(p.number)} · ${p.title}` } }));
  reveal(el);
  const pane = $('[data-pane]', el);

  async function open(k) {
    tab = k;
    if (typeof cleanup === 'function') cleanup(); cleanup = null;
    $$('[data-tab]', el).forEach((b) => { b.classList.toggle('is-on', b.dataset.tab === k); b.setAttribute('aria-selected', b.dataset.tab === k); });
    history.replaceState(null, '', `#/projects/${p.id}${k === 'overview' ? '' : '?tab=' + k}`);
    pane.innerHTML = String(skeleton(1, 'af-skel-card'));
    if (k === 'overview') return paintOverview();
    if (k === 'files') return paintFiles();
    if (k === 'review') { pane.innerHTML = ''; const box = document.createElement('div'); pane.appendChild(box); cleanup = await mountReview(box, { projectId: p.id }); return; }
    if (k === 'messages') return paintMessages();
    if (k === 'history') return paintHistory();
  }
  $$('[data-tab]', el).forEach((b) => b.addEventListener('click', () => open(b.dataset.tab)));

  // ---------------------------------------------------------- overview
  async function paintOverview() {
    const { data: boards } = await supabase.from('moodboards').select('id,title,updated_at').eq('project_id', p.id);
    if (tab !== 'overview') return;
    pane.innerHTML = String(html`
      <section class="doc-sec"><h3>${t('projects.spec')}</h3><div class="af-md">${md(p.spec_md || '—')}</div></section>
      <section class="doc-sec"><h3>${t('projects.moodboards')}</h3>
        ${(boards || []).length ? html`<div class="ov-list">${boards.map((b) => html`<a href="#/moodboard/${b.id}">${icon('mood')}<span class="ov-list__main"><b>${b.title}</b><small>${fmtDate(b.updated_at)}</small></span>${icon('arrowR')}</a>`)}</div>`
          : html`<p class="af-muted">${t('pd.noBoards')} <a class="af-link" href="#/moodboard">${t('mood.newBoard')} →</a></p>`}
      </section>
      <section class="doc-sec"><h3>${t('pd.next')}</h3>
        <div class="af-row"><button type="button" class="af-btn af-btn--sm" data-go-tab="messages">${icon('messages')}<span>${t('projects.tabMessages')}</span></button>
          <button type="button" class="af-btn af-btn--sm" data-go-tab="files">${icon('files')}<span>${t('projects.tabFiles')}</span></button>
          <button type="button" class="af-btn af-btn--sm" data-go-tab="review">${icon('image')}<span>${t('projects.tabReview')}</span></button></div>
      </section>`);
    $$('[data-go-tab]', pane).forEach((b) => b.addEventListener('click', () => open(b.dataset.goTab)));
  }

  // ---------------------------------------------------------- files
  async function paintFiles() {
    const files = await listFiles({ projectId: p.id });
    const imgs = files.filter((f) => f.mime.startsWith('image/'));
    const thumbs = await signedUrls('project-files', imgs.map((f) => f.path));
    pane.innerHTML = String(html`<section class="doc-sec">
      <div class="af-section__head"><h3>${t('projects.tabFiles')}</h3>
        <label class="af-btn af-btn--sm">${icon('upload')}<span>${t('projects.uploadRef')}</span><input type="file" multiple hidden data-up /></label></div>
      ${files.length ? html`<div class="pr-files">${files.map((f) => fileRow(f, thumbs[f.path]))}</div>` : emptyState(t('projects.noFiles'))}</section>`);
    $('[data-up]', pane).addEventListener('change', async (e) => {
      const list = Array.from(e.target.files || []); if (!list.length) return;
      const lbl = e.target.closest('label'); setBusy(lbl, true);
      for (const f of list) {
        try { await uploadFile(f, { folder: p.id, projectId: p.id, kind: f.type.startsWith('image/') ? 'reference' : 'material' }); }
        catch (err) { toast(t(err.i18n || 'errors.generic', { mb: err.mb }), 'err'); }
      }
      paintFiles();
    });
    bindFileRows(pane, files, paintFiles);
  }

  // ---------------------------------------------------------- messages
  async function paintMessages() {
    let { data: th } = await supabase.from('threads').select('id').eq('project_id', p.id).order('created_at').limit(1).maybeSingle();
    if (!th) {
      const r = await supabase.from('threads').insert({ client_id: auth.user.id, project_id: p.id, subject: p.title.slice(0, 160) }).select('id').single();
      th = r.data;
    }
    if (!th) { pane.innerHTML = String(errorState()); return; }
    pane.innerHTML = '<div class="msg" style="grid-template-columns:1fr"><div class="msg-pane" data-chat></div></div>';
    pane.querySelector('.msg').classList.add('has-thread');
    cleanup = mountChat($('[data-chat]', pane), th.id);
  }

  // ---------------------------------------------------------- history
  async function paintHistory() {
    const rows = await projectHistory(p.id);
    pane.innerHTML = String(html`<section class="doc-sec"><h3>${t('projects.history')}</h3><ol class="pr-timeline">${rows.map((r) => html`
      <li><b>${t('status.' + r.to_status)}</b>${r.note ? html`<p>${r.note}</p>` : ''}<small>${fmtDateTime(r.created_at)}</small></li>`)}</ol></section>`);
  }

  await open(tab);
  return () => { if (typeof cleanup === 'function') cleanup(); };
}

export function fileRow(f, thumb, { showProject = '' } = {}) {
  const locked = f.kind === 'final' || f.kind === 'render' || f.uploaded_by !== auth.user.id;
  return html`<div class="pr-file" data-file="${f.id}">
    <span class="pr-file__ico">${thumb ? html`<img src="${thumb}" alt="" loading="lazy" />` : icon('files')}</span>
    <span class="pr-file__main"><b>${f.name}</b><small>${t('files.kinds.' + f.kind)} · ${fmtSize(f.size)} · ${fmtDate(f.created_at)}${showProject ? ' · ' + showProject : ''}</small></span>
    ${f.kind === 'final' ? html`<span class="af-pill af-pill--done" title="${t('files.protected')}">${icon('lock')} ${t('projects.finalBadge')}</span>` : ''}
    <button type="button" class="af-icon-btn" data-dl="${f.id}" aria-label="${t('common.download')}">${icon('download')}</button>
    ${locked ? '' : html`<button type="button" class="af-icon-btn" data-rm="${f.id}" aria-label="${t('common.delete')}">${icon('trash')}</button>`}
  </div>`;
}

export function bindFileRows(root, files, refresh) {
  // tap on an image thumbnail → full-size preview (signed URL; nothing is executed)
  $$('.pr-file__ico img', root).forEach((img) => {
    const row = img.closest('[data-file]'); const f = files.find((x) => x.id === row?.dataset.file);
    if (!f || !f.mime?.startsWith('image/')) return;
    img.setAttribute('role', 'button'); img.setAttribute('tabindex', '0'); img.setAttribute('aria-label', t('files.preview', { name: f.name }));
    const open = async () => {
      const url = await signedUrl('project-files', f.path);
      if (!url) return toast(t('errors.generic'), 'err');
      const body = document.createElement('div'); body.className = 'af-preview';
      const im = new Image(); im.alt = f.name; im.src = url; im.decoding = 'async'; body.appendChild(im);
      const res = await modal({ title: f.name, size: 'lg', body, actions: [{ label: t('common.close'), value: null }, { label: t('common.download'), primary: true, value: 'dl' }] });
      if (res === 'dl') { const d = await signedUrl('project-files', f.path, { download: f.name }); if (d) window.open(d, '_blank', 'noopener'); }
    };
    img.addEventListener('click', open);
    img.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
  });
  $$('[data-dl]', root).forEach((b) => b.addEventListener('click', async () => {
    const f = files.find((x) => x.id === b.dataset.dl);
    const url = await signedUrl('project-files', f.path, { download: f.name });
    if (url) window.open(url, '_blank', 'noopener'); else toast(t('errors.generic'), 'err');
  }));
  $$('[data-rm]', root).forEach((b) => b.addEventListener('click', async () => {
    const f = files.find((x) => x.id === b.dataset.rm);
    if (!(await confirmDialog(t('common.delete'), t('files.deleteConfirm', { name: f.name }), { danger: true, okLabel: t('common.delete') }))) return;
    try { await deleteFile(f); toast(t('common.saved'), 'ok', 1500); refresh(); } catch { toast(t('errors.forbidden'), 'err'); }
  }));
}
