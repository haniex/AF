// =====================================================================
// AF STUDIO Phase 3 — Избранное (#/favorites), Недавние (#/recent), Корзина (#/trash).
// Favorites unite projects, documents, folders, files and tasks (+ portfolio works of version 2.0).
// Recent = what the user opened (server list per account, so it follows the user to any device)
// + changes from the activity log; studio orders, messages and AF AI chats stay in their own tab.
// =====================================================================
import { t } from '../core/i18n.js';
import { html, icon, fmtRelative, fmtDateTime, fmtSize, confirmDialog, toast, emptyState, skeleton, $, $$ } from '../core/ui.js';
import { supabase } from '../lib/supabase.js';
import { auth } from '../core/auth.js';
import * as W from '../core/ws-api.js';
import { activityGroups } from '../components/ws-activity.js';
import { typeIcon, projectBadge, fileBadge, folderIcon, hrefOf, titleOf, toastError, errorNote, starBtn, bindStars } from '../components/ws-ui.js';
import { listProjects as listOrders, listFiles as listOrderFiles, listThreads, getPortfolio, getFavorites, withMedia } from '../core/api.js';
import { mergeRecent } from '../core/search-utils.js';
import { groupByDate } from '../core/ai-chat-utils.js';

const TYPES = ['project', 'document', 'folder', 'file', 'task'];

function entityRow(type, row, { star = false, on = false, projects = null, at = null } = {}) {
  const p = projects && row.project_id && type !== 'project' ? projects.get(row.project_id) : null;
  const lead = type === 'project' ? projectBadge(row) : type === 'file' ? html`<span class="ws-row__ico ws-row__ico--file">${fileBadge(row)}</span>` : type === 'folder' ? html`<span class="ws-row__ico ws-ink--${row.color}">${folderIcon()}</span>` : html`<span class="ws-row__ico">${typeIcon(type)}</span>`;
  const sub = [t('w3.types.' + type), p?.title, type === 'file' ? fmtSize(row.size) : '', type === 'task' ? t('w3.tk.st.' + row.status) : ''].filter(Boolean).join(' · ');
  const when = at || row.updated_at || row.created_at;
  return html`<div class="ws-row"><a class="ws-row__main" href="${hrefOf(type, row)}">${lead}<span class="ws-row__txt"><b>${titleOf(type, row)}</b><small>${sub}</small></span></a>
    <time class="ws-row__meta" title="${fmtDateTime(when)}">${fmtRelative(when)}</time>${star ? starBtn(type, row.id, on) : ''}</div>`;
}

// =====================================================================
export async function renderFavorites(el) {
  el.innerHTML = String(html`<header class="af-page-head wx-page-head"><div><h2>${t('w3.fav.title')}</h2><p>${t('w3.fav.sub')}</p></div></header>
    <div data-ws>${skeleton(3, 'af-skel-row')}</div><div data-works></div>`);
  let rows; let map; let projects;
  try { [rows, projects] = await Promise.all([W.favoriteRows(true), W.listProjects()]); map = await W.resolveEntities(rows); }
  catch (e) { $('[data-ws]', el).innerHTML = String(errorNote(e)); rows = null; }
  if (!el.isConnected) return undefined;
  const pm = new Map((projects || []).map((p) => [p.id, p]));
  if (rows) {
    const groups = TYPES.map((type) => ({ type, items: rows.filter((r) => r.entity_type === type).map((r) => map.get(type + ':' + r.entity_id)).filter(Boolean) })).filter((g) => g.items.length);
    $('[data-ws]', el).innerHTML = String(groups.length ? html`${groups.map((g) => html`<section class="wxo-sec ws-sec"><header class="wxo-sec__head"><h3><span>${t('w3.typesPl.' + g.type)}</span><em class="wxo-count">${g.items.length}</em></h3></header>
        <div class="ws-list">${g.items.map((r) => entityRow(g.type, r, { star: true, on: true, projects: pm }))}</div></section>`)}`
      : html`<div class="wxo-empty">${icon('heart')}<b>${t('w3.fav.empty')}</b><p>${t('w3.fav.emptyText')}</p></div>`);
    bindStars($('[data-ws]', el), (type, id, on) => { if (!on) $(`[data-star="${type}:${id}"]`, el)?.closest('.ws-row')?.remove(); });
  }
  // portfolio works saved in version 2.0 (studio portfolio)
  try {
    const [items, favs] = await Promise.all([getPortfolio(), getFavorites()]);
    const list = await withMedia(items.filter((p) => favs.has(p.id)));
    if (list.length && el.isConnected) {
      const { cardHtml, bindFavs } = await import('./portfolio.js');
      const box = $('[data-works]', el);
      box.innerHTML = String(html`<section class="wxo-sec ws-sec"><header class="wxo-sec__head"><h3><span>${t('w3.fav.works')}</span><em class="wxo-count">${list.length}</em></h3><a class="af-link" href="#/portfolio">${t('nav.portfolio')} →</a></header>
        <div class="pf-grid" data-grid>${list.map((p) => cardHtml(p, favs))}</div></section>`);
      bindFavs($('[data-grid]', box), favs, (id, on) => { if (!on) box.querySelector(`[data-id="${id}"]`)?.remove(); });
    }
  } catch (_) { /* portfolio is optional here */ }
  return undefined;
}

// =====================================================================
export async function renderRecent(el, { query = {} } = {}) {
  let tab = ['opened', 'changes', 'studio'].includes(query.tab) ? query.tab : 'opened';
  el.innerHTML = String(html`<header class="af-page-head wx-page-head"><div><h2>${t('nav.recent')}</h2><p>${t('w3.rc.sub')}</p></div></header>
    <nav class="af-tabs" role="tablist">${['opened', 'changes', 'studio'].map((k) => html`<button type="button" role="tab" data-tab="${k}">${t('w3.rc.tab.' + k)}</button>`)}</nav>
    <div data-pane></div>`);
  const pane = $('[data-pane]', el);
  let projects = null;
  const pm = async () => { if (!projects) projects = new Map((await W.listProjects().catch(() => [])).map((p) => [p.id, p])); return projects; };

  async function open(k) {
    tab = k; history.replaceState(null, '', '#/recent' + (k === 'opened' ? '' : '?tab=' + k));
    $$('[data-tab]', el).forEach((b) => { const on = b.dataset.tab === k; b.classList.toggle('is-on', on); b.setAttribute('aria-selected', String(on)); });
    pane.innerHTML = String(skeleton(4, 'af-skel-row'));
    if (k === 'opened') {
      try {
        const rows = await W.listRecent(40); const map = await W.resolveEntities(rows); const p = await pm();
        if (tab !== k) return;
        const items = rows.map((r) => ({ ...r, row: map.get(r.entity_type + ':' + r.entity_id), updated_at: r.opened_at })).filter((r) => r.row);
        pane.innerHTML = String(items.length ? html`${groupByDate(items).map((g) => html`<section class="rc-group"><h3>${t('ax.when.' + g.key)}</h3>
          <div class="ws-list">${g.items.map((r) => entityRow(r.entity_type, r.row, { projects: p, at: r.opened_at }))}</div></section>`)}`
          : html`<div class="wxo-empty">${icon('clock')}<b>${t('w3.rc.emptyOpened')}</b><p>${t('w3.rc.emptyOpenedText')}</p></div>`);
      } catch (e) { pane.innerHTML = String(errorNote(e)); }
      return;
    }
    if (k === 'changes') {
      try {
        const rows = await W.listActivity({ limit: 120 }); const p = await pm();
        if (tab !== k) return;
        pane.innerHTML = String(rows.length ? activityGroups(rows, { projects: p }) : html`<p class="wxo-note">${t('w3.c.noActivity')}</p>`);
      } catch (e) { pane.innerHTML = String(errorNote(e)); }
      return;
    }
    // studio orders, order files, messages, AF AI chats and moodboards (version 2.0 data)
    const settle = (pr) => pr.then((v) => v, () => null);
    const [orders, files, threads, chats, boards] = await Promise.all([
      settle(listOrders()), settle(listOrderFiles()), settle(listThreads()),
      settle(supabase.from('ai_conversations').select('id,title,updated_at').eq('user_id', auth.user.id).order('updated_at', { ascending: false }).limit(30).then((r) => { if (r.error) throw r.error; return r.data; })),
      settle(supabase.from('moodboards').select('id,title,updated_at').eq('user_id', auth.user.id).order('updated_at', { ascending: false }).limit(30).then((r) => { if (r.error) throw r.error; return r.data; })),
    ]);
    if (tab !== k) return;
    const KIND = { project: ['portfolio', 'w3.pr.orders'], file: ['files', 'w3.fl.orderFiles'], thread: ['messages', 'nav.messages'], chat: ['ai', 'nav.ai'], board: ['mood', 'nav.moodboard'] };
    const rows = mergeRecent({ projects: orders || [], files: files || [], threads: threads || [], chats: chats || [], boards: boards || [] });
    pane.innerHTML = String(rows.length ? html`${groupByDate(rows).map((g) => html`<section class="rc-group"><h3>${t('ax.when.' + g.key)}</h3>
      <div class="ws-list">${g.items.map((r) => html`<a class="ws-row" href="${r.href}"><span class="ws-row__main"><span class="ws-row__ico">${icon(KIND[r.kind][0])}</span><span class="ws-row__txt"><b>${r.title}</b><small>${t(KIND[r.kind][1])}${r.sub ? ' · ' + r.sub : ''}</small></span></span>
        ${r.status ? html`<span class="af-pill af-pill--${r.status}">${t('status.' + r.status)}</span>` : ''}<time class="ws-row__meta" title="${fmtDateTime(r.at)}">${fmtRelative(r.at)}</time></a>`)}</div></section>`)}`
      : String(emptyState(t('rc.empty'), t('rc.emptySub'))));
  }
  $$('[data-tab]', el).forEach((b) => b.addEventListener('click', () => open(b.dataset.tab)));
  await open(tab);
  return undefined;
}

// =====================================================================
export async function renderTrash(el) {
  el.innerHTML = String(html`<header class="af-page-head wx-page-head"><div><h2>${t('w3.tr.title')}</h2><p>${t('w3.tr.sub')}</p></div>
    <button type="button" class="wx-btn" data-empty hidden>${icon('trash')}<span>${t('w3.tr.emptyAll')}</span></button></header>
    <div data-list>${skeleton(3, 'af-skel-row')}</div>`);
  let data = null;
  async function load() {
    try { data = await W.listTrash(); } catch (e) { $('[data-list]', el).innerHTML = String(errorNote(e)); return; }
    if (!el.isConnected) return;
    const all = ['project', 'document', 'file', 'task'].flatMap((type) => data[type].map((r) => ({ type, r })));
    $('[data-empty]', el).hidden = !all.length;
    if (!all.length) { $('[data-list]', el).innerHTML = String(html`<div class="wxo-empty">${icon('trash')}<b>${t('w3.tr.empty')}</b><p>${t('w3.tr.emptyText')}</p></div>`); return; }
    all.sort((a, b) => Date.parse(b.r.deleted_at) - Date.parse(a.r.deleted_at));
    $('[data-list]', el).innerHTML = String(html`<p class="wxo-note wxo-note--small">${icon('lock')}<span>${t('w3.tr.note')}</span></p><div class="ws-list">${all.map(({ type, r }) => html`<div class="ws-row">
      <span class="ws-row__main">${type === 'project' ? projectBadge(r) : type === 'file' ? html`<span class="ws-row__ico ws-row__ico--file">${fileBadge(r)}</span>` : html`<span class="ws-row__ico">${typeIcon(type)}</span>`}
        <span class="ws-row__txt"><b>${titleOf(type, r)}</b><small>${t('w3.types.' + type)}${type === 'project' ? ' · ' + t('w3.tr.withContents') : ''}</small></span></span>
      <time class="ws-row__meta" title="${fmtDateTime(r.deleted_at)}">${t('w3.tr.deletedWhen', { when: fmtRelative(r.deleted_at) })}</time>
      <button type="button" class="wx-btn" data-restore="${type}:${r.id}">${t('w3.c.restore')}</button>
      <button type="button" class="wx-icon wx-icon--sm" data-purge="${type}:${r.id}" aria-label="${t('w3.c.purge')}" title="${t('w3.c.purge')}">${icon('x')}</button></div>`)}</div>`);
    $$('[data-restore]', el).forEach((b) => b.addEventListener('click', async () => { const [type, id] = b.dataset.restore.split(':'); try { await W.restore(type, id); toast(t('w3.c.restored'), 'ok', 1600); load(); } catch (e) { toastError(e); } }));
    $$('[data-purge]', el).forEach((b) => b.addEventListener('click', async () => {
      const [type, id] = b.dataset.purge.split(':');
      if (!(await confirmDialog(t('w3.c.purge'), t(type === 'project' ? 'w3.tr.purgeProject' : 'w3.tr.purgeText'), { danger: true, okLabel: t('w3.c.purge') }))) return;
      try { await W.purge(type, id); toast(t('w3.tr.purged'), 'ok', 1600); load(); } catch (e) { toastError(e); }
    }));
  }
  $('[data-empty]', el).addEventListener('click', async () => {
    if (!data || !(await confirmDialog(t('w3.tr.emptyAll'), t('w3.tr.emptyAllText'), { danger: true, okLabel: t('w3.tr.emptyAll') }))) return;
    try {
      for (const type of ['task', 'file', 'document', 'project']) for (const r of data[type]) await W.purge(type, r.id);
      toast(t('w3.tr.purged'), 'ok', 1600);
    } catch (e) { toastError(e); }
    load();
  });
  await load();
  return undefined;
}
