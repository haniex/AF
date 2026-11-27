// AF STUDIO 3.3 — Проекты (#/projects): a database with table and gallery views.
import { t, loc } from '../core/i18n.js';
import { html, icon, fmtDate, fmtRelative, fmtDateTime, projectNo, emptyState, errorState, bindRowLinks, $, $$, toast } from '../core/ui.js';
import { listProjects, getServices, projectCovers } from '../core/api.js';
import { getPreferences, savePreferences, sortProjects, rememberedFilter, rememberFilter } from '../core/preferences.js';

export const STATUSES = ['new', 'awaiting', 'brief_approved', 'concept', 'production', 'review', 'revisions', 'done'];
let filter = 'all';

export async function render(el) {
  const ws = getPreferences().workspace;
  filter = rememberedFilter('projects', 'all');
  let view = ws.projects_view === 'list' ? 'table' : 'gallery';
  let shown = ws.page_size;
  el.innerHTML = String(html`
    <header class="af-page-head">
      <div><h2>${t('projects.title')}</h2><p>${t('projects.sub')}</p></div>
      <a class="af-btn af-btn--primary" href="#/builder">${icon('plus')}<span>${t('builder.newProject')}</span></a></header>
    <div class="db-bar">
      <div class="af-chips" data-filters></div>
      <div class="af-seg" role="group" aria-label="${t('ws.view')}">
        <button type="button" data-view="table">${t('ws.viewTable')}</button><button type="button" data-view="gallery">${t('ws.viewGallery')}</button>
      </div>
    </div>
    <div data-list><div class="af-skel af-skel-row"></div><div class="af-skel af-skel-row"></div><div class="af-skel af-skel-row"></div></div>
    <div class="ws-more" data-more hidden></div>`);
  let projects; let services; let covers = {};
  try {
    [projects, services] = await Promise.all([listProjects(), getServices()]);
    covers = await projectCovers(projects).catch(() => ({}));
  } catch (e) { console.error(e); $('[data-list]', el).innerHTML = String(errorState()); return; }
  if (!el.isConnected) return;
  projects = sortProjects(projects, ws.projects_sort);
  const svc = Object.fromEntries(services.map((s) => [s.id, s]));
  const used = STATUSES.filter((s) => projects.some((p) => p.status === s));
  if (filter !== 'all' && !used.includes(filter)) filter = 'all';

  const paintView = () => $$('[data-view]', el).forEach((b) => b.classList.toggle('is-on', b.dataset.view === view));
  $$('[data-view]', el).forEach((b) => b.addEventListener('click', async () => {
    if (b.dataset.view === view) return;
    view = b.dataset.view; paintView(); paint();
    try { await savePreferences('workspace', { projects_view: view === 'table' ? 'list' : 'grid' }); } catch (_) { toast(t('sc.err.generic'), 'err'); }
  }));
  paintView();

  function paint() {
    $('[data-filters]', el).innerHTML = projects.length ? String(html`
      <button type="button" class="af-chip ${filter === 'all' ? 'is-on' : ''}" data-f="all">${t('projects.all')} <span class="af-num">${projects.length}</span></button>
      ${used.map((s) => html`<button type="button" class="af-chip ${filter === s ? 'is-on' : ''}" data-f="${s}">${t('status.' + s)} <span class="af-num">${projects.filter((p) => p.status === s).length}</span></button>`)}`) : '';
    $$('[data-f]', el).forEach((b) => b.addEventListener('click', () => { filter = b.dataset.f; rememberFilter('projects', filter); shown = ws.page_size; paint(); }));
    const all = projects.filter((p) => filter === 'all' || p.status === filter);
    const list = all.slice(0, shown);
    const more = $('[data-more]', el);
    more.hidden = all.length <= shown;
    more.innerHTML = all.length > shown ? String(html`<button type="button" class="af-btn">${t('ws.showMore', { n: Math.min(ws.page_size, all.length - shown), total: all.length })}</button>`) : '';
    $('button', more)?.addEventListener('click', () => { shown += ws.page_size; paint(); });
    const box = $('[data-list]', el);
    if (!projects.length) {
      box.innerHTML = String(emptyState(t('projects.empty'), t('projects.emptySub'), html`<a class="af-btn af-btn--primary" href="#/builder">${t('builder.newProject')}</a>`));
      return;
    }
    if (view === 'table') {
      box.innerHTML = String(html`<div class="af-table-wrap"><table class="dbt">
        <thead><tr><th>${t('ws.colName')}</th><th class="dbt-hide-s">${t('ws.colType')}</th><th>${t('ws.colStatus')}</th><th class="dbt-hide-m">${t('projects.deadline')}</th><th class="dbt-hide-s">${t('ws.colUpdated')}</th></tr></thead>
        <tbody>${list.map((p) => html`<tr data-href="#/projects/${p.id}">
          <td><a class="dbt-title" href="#/projects/${p.id}">${covers[p.id] ? html`<img src="${covers[p.id]}" alt="" loading="lazy" />` : html`<span class="dbt-ico">${icon('projects')}</span>`}<span><b>${p.title}</b><small>${projectNo(p.number)}</small></span></a></td>
          <td class="dbt-hide-s af-muted">${loc(svc[p.service_id], 'title') || '—'}</td>
          <td><span class="af-pill af-pill--${p.status}">${t('status.' + p.status)}</span></td>
          <td class="dbt-hide-m af-muted">${p.deadline ? fmtDate(p.deadline) : '—'}</td>
          <td class="dbt-hide-s af-muted" title="${fmtDateTime(p.updated_at)}">${fmtRelative(p.updated_at || p.created_at)}</td></tr>`)}</tbody></table></div>`);
      bindRowLinks(box);
    } else {
      box.innerHTML = String(html`<div class="pr-gallery">${list.map((p) => html`
        <a class="pr-card" href="#/projects/${p.id}">
          <div class="pr-card__img">${covers[p.id] ? html`<img src="${covers[p.id]}" alt="" loading="lazy" />` : html`<span>${projectNo(p.number)}</span>`}</div>
          <div class="pr-card__body">
            <b>${p.title}</b>
            <dl class="pr-card__meta">
              <div><dt>${t('ws.colStatus')}</dt><dd><span class="af-pill af-pill--${p.status}">${t('status.' + p.status)}</span></dd></div>
              <div><dt>${t('ws.colType')}</dt><dd>${loc(svc[p.service_id], 'title') || '—'}</dd></div>
              <div><dt>${t('ws.colUpdated')}</dt><dd>${fmtRelative(p.updated_at || p.created_at)}</dd></div>
            </dl>
          </div>
        </a>`)}</div>`);
    }
  }
  paint();
}
