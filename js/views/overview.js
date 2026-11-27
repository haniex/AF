// =====================================================================
// AF STUDIO 2A — Overview (#/overview)
// One calm workspace page: welcome, quick creation, continue working, projects, files,
// next actions, AF AI and activity. Two clearly separated views (Phase 1A rule):
//  • Client: own projects / files / actions / activity.
//  • Admin:  studio summary from admin_stats / admin_activity, latest requests of all clients,
//            unanswered threads and the owner's own events — links lead to AF Admin.
// Every row comes from Supabase through RLS-protected queries / existing RPCs; empty states
// never invent data. Personal quick tasks and pinned projects are stored on this device only.
// =====================================================================
import { t, loc } from '../core/i18n.js';
import { html, icon, fmtRelative, fmtDateTime, fmtSize, fmtDate, projectNo, toast, $, $$ } from '../core/ui.js';
import { auth } from '../core/auth.js';
import { supabase, signedUrls } from '../lib/supabase.js';
import {
  listProjects, getServices, projectCovers, listThreads, listNotifications,
  listUnreadNotifications, unreadThreadIds, listFiles, markNotificationsRead, getDraft,
} from '../core/api.js';
import { notifText, openNotifLink, refreshNotifications, runCreate } from '../app/shell.js';
import { navigate } from '../core/router.js';
import { getPreferences, savePreferences } from '../core/preferences.js';
import { setAiLaunch } from '../core/launch.js';
import { wxIcon } from '../core/wx-icons.js';
import { getPins, togglePin, getVisits, continueList, getTasks, addTask, toggleTask } from '../core/local-store.js';
import * as WS from '../core/ws-api.js';
import { sortItems, upcoming, dueState, localDay } from '../core/ws-model.js';
import { projectBadge, fileBadge, typeIcon, priorityPill, hrefOf, errorNote as wsErrorNote } from '../components/ws-ui.js';
import { activityFeed } from '../components/ws-activity.js';
import {
  isActive, firstName, greetingKey, byUpdated, needsAttention, attentionItems, buildActivity, ATTENTION_TYPES,
} from '../core/workspace.js';

export { isActive, firstName, greetingKey, byUpdated, needsAttention, buildActivity, ATTENTION_TYPES };

const errRow = () => html`<p class="wxo-note">${t('ws.loadError')} <button type="button" class="af-link" data-reload-view>${t('common.retry')}</button></p>`;
const skelRows = (n = 3) => html`${Array.from({ length: n }, () => html`<div class="af-skel af-skel-row"></div>`)}`;
const settled = (r) => (r.status === 'fulfilled' ? r.value : null);
const q = (p) => p.then((r) => { if (r.error) throw r.error; return r.data; });

// ---------------------------------------------------------------- shared blocks (both views)
function welcome(eyebrow) {
  return html`<header class="wxo-head">
    <p class="wxo-eyebrow" data-greet>${eyebrow}</p>
    <h2 class="wxo-title">${t('wx.ov.title')}</h2>
    <p class="wxo-sub">${t('wx.ov.sub')}</p>
  </header>`;
}

const CREATE = [['project', 'projects'], ['chat', 'wx:chat'], ['document', 'wx:doc'], ['site', 'wx:site'], ['slides', 'wx:slides']];
const ico = (n) => (n.startsWith('wx:') ? wxIcon(n.slice(3)) : icon(n));
function quickCreate() {
  return html`<section class="wxo-create" aria-label="${t('wx.ov.create')}">
    <h3 class="wxo-label">${t('wx.ov.create')}</h3>
    <div class="wxo-create__row">${CREATE.map(([k, ic]) => html`<button type="button" class="wxo-act" data-create-ov="${k}">
      <span class="wxo-act__ico">${ico(ic)}</span><span class="wxo-act__txt"><b>${t('wx.create.' + k)}</b><small>${t('wx.create.' + k + 'Hint')}</small></span></button>`)}</div>
  </section>`;
}

function aiBox() {
  return html`<section class="wxo-sec wxo-ai" aria-labelledby="wxo-ai-h">
    <header class="wxo-sec__head"><h3 id="wxo-ai-h">${icon('ai')}<span>${t('wx.ov.ai')}</span></h3><a class="af-link" href="#/ai">${t('wx.ov.aiOpen')} →</a></header>
    <form class="wxo-ai__form" data-ai-form>
      <textarea rows="3" maxlength="4000" placeholder="${t('wx.ov.aiPh')}" aria-label="${t('wx.ov.aiPh')}"></textarea>
      <div class="wxo-ai__bar">
        <div class="wxo-ai__chips">${[1, 2, 3].map((i) => html`<button type="button" class="af-chip" data-ai-ex>${t('wx.ov.aiEx' + i)}</button>`)}</div>
        <button type="submit" class="wx-btn wx-btn--primary wxo-ai__send" aria-label="${t('common.send')}" disabled>${icon('send')}</button>
      </div>
    </form>
    <div class="wxo-ai__recent" data-ai-recent></div>
  </section>`;
}
function bindAiBox(el) {
  const form = $('[data-ai-form]', el); if (!form) return;
  const ta = $('textarea', form); const btn = $('[type=submit]', form);
  const sync = () => { btn.disabled = !ta.value.trim(); };
  ta.addEventListener('input', sync);
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });
  $$('[data-ai-ex]', form).forEach((b) => b.addEventListener('click', () => { ta.value = b.textContent; sync(); ta.focus(); }));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = ta.value.trim(); if (!text) return;
    setAiLaunch({ mode: 'chat', text, send: true });
    navigate('/ai');
  });
  // the user's own last AF AI conversations
  q(supabase.from('ai_conversations').select('id,title,updated_at').eq('user_id', auth.user.id).order('updated_at', { ascending: false }).limit(3))
    .then((rows) => {
      const box = $('[data-ai-recent]', el); if (!box || !rows?.length) return;
      box.innerHTML = String(html`<p class="wxo-label">${t('wx.ov.aiRecent')}</p>${rows.map((c) => html`<a class="wxo-line" href="#/ai/${c.id}">${wxIcon('chat')}<span class="wxo-line__main"><b>${c.title || 'AF AI'}</b></span><time>${fmtRelative(c.updated_at)}</time></a>`)}`);
    }).catch(() => { /* history is optional here; AF AI shows its own errors */ });
}

function bindShared(el) {
  $$('[data-create-ov]', el).forEach((b) => b.addEventListener('click', () => runCreate(b.dataset.createOv)));
  bindAiBox(el);
  if (!el.dataset.reloadBound) {
    el.dataset.reloadBound = '1';
    el.addEventListener('click', (e) => { if (e.target.closest('[data-reload-view]')) navigate('/overview'); });
  }
}

const FILE_ICON = (f) => (f.mime?.startsWith('image/') ? 'image' : /pdf|word|text|document/.test(f.mime || '') ? 'wx:doc' : 'files');

export async function render(el, ctx = {}) {
  // Phase 3: Overview is the user's workspace for every account. The studio summary of an administrator
  // (admin_stats, requests, unanswered threads) opens with #/overview?view=studio.
  if (ctx.query?.view !== 'studio') return renderClient(el);
  return auth.isAdmin ? renderAdmin(el) : renderClient(el);
}

// =====================================================================
// CLIENT — Phase 3: the universal workspace (projects, documents, files, tasks, favorites, activity)
// + the studio block (renders to approve, replies) when the account has studio orders.
// =====================================================================
const WS_CREATE = [['project', 'projects'], ['document', 'wx:doc'], ['upload', 'upload'], ['task', 'wx:tasks'], ['chat', 'wx:chat']];
function wsQuickCreate() {
  return html`<section class="wxo-create" aria-label="${t('wx.ov.create')}">
    <h3 class="wxo-label">${t('wx.ov.create')}</h3>
    <div class="wxo-create__row">${WS_CREATE.map(([k, ic]) => html`<button type="button" class="wxo-act" data-create-ov="${k}">
      <span class="wxo-act__ico">${ico(ic)}</span><span class="wxo-act__txt"><b>${t('w3.ov.q.' + k)}</b><small>${t('w3.ov.q.' + k + 'Hint')}</small></span></button>`)}</div>
  </section>`;
}

async function renderClient(el) {
  const name = firstName(auth.profile, auth.user?.email);
  el.innerHTML = String(html`
  <div class="wxo">
    ${welcome(t(greetingKey(new Date().getHours()), { name }))}
    ${wsQuickCreate()}
    <div data-ws-body>
      <section class="wxo-continue"><h3 class="wxo-label">${t('wx.ov.continue')}</h3>
        <div class="wxo-continue__row">${Array.from({ length: 3 }, () => html`<div class="af-skel wxo-skel-tile"></div>`)}</div></section>
    </div>
    ${auth.isAdmin ? '' : html`<div data-studio></div>`}
  </div>`);
  bindShared(el);
  ovOff?.();
  let timer = 0;
  const off = WS.onChanged((d) => { if (!d.quiet) { clearTimeout(timer); timer = setTimeout(() => { if (el.isConnected) renderClient(el); }, 600); } });
  ovOff = () => { off(); clearTimeout(timer); ovOff = null; };

  let snap; let favRows = []; let recent = []; let activity = []; let entities = new Map();
  try {
    snap = await WS.snapshot();
    if (!snap.projects) throw Object.assign(new Error('load'), { i18n: 'w3.c.loadError' });
    [favRows, recent, activity] = await Promise.all([WS.favoriteRows(true).catch(() => []), WS.listRecent(12).catch(() => []), WS.listActivity({ limit: 10 }).catch(() => null)]);
    entities = await WS.resolveEntities([...favRows.slice(0, 12), ...recent]).catch(() => new Map());
  } catch (e) {
    if (el.isConnected) $('[data-ws-body]', el).innerHTML = String(wsErrorNote(e));
    paintStudio(el);
    return () => ovOff?.();
  }
  if (!el.isConnected) return () => ovOff?.();
  const pm = new Map(snap.projects.map((p) => [p.id, p]));
  const known = (x) => !x.project_id || pm.has(x.project_id); // materials of projects in the trash stay hidden
  const docs = (snap.documents || []).filter(known);
  const files = (snap.files || []).filter(known);
  const tasks = (snap.tasks || []).filter(known);
  const active = snap.projects.filter((p) => p.status === 'active');
  const inWork = sortItems(tasks.filter((x) => x.status === 'in_progress' || x.status === 'in_review'), 'priority');
  const due = upcoming(tasks, 14).slice(0, 6);

  const bits = [t(greetingKey(new Date().getHours()), { name })];
  if (active.length) bits.push(t('w3.ov.activeN', { n: active.length }));
  if (inWork.length) bits.push(t('w3.ov.inWorkN', { n: inWork.length }));
  const overdue = tasks.filter((x) => dueState(x) === 'overdue').length;
  if (overdue) bits.push(t('w3.ov.overdueN', { n: overdue }));
  const g = $('[data-greet]', el); if (g) g.textContent = bits.join(' · ');

  const body = $('[data-ws-body]', el);
  const openTasks = tasks.filter((x) => x.status !== 'done').length;
  const kpis = html`<section class="ws-kpis" aria-label="${t('w3.ov.summary')}"><dl class="wxo-kpis__row">
    <div class="wxo-kpi"><a class="ws-kpi__link" href="#/projects"><dt>${t('w3.ov.k.projects')}</dt><dd class="af-num">${snap.projects.length}</dd></a></div>
    <div class="wxo-kpi"><a class="ws-kpi__link" href="#/projects"><dt>${t('w3.ov.k.active')}</dt><dd class="af-num">${active.length}</dd></a></div>
    <div class="wxo-kpi"><a class="ws-kpi__link" href="#/documents"><dt>${t('w3.ov.k.docs')}</dt><dd class="af-num">${docs.length}</dd></a></div>
    <div class="wxo-kpi"><a class="ws-kpi__link" href="#/files"><dt>${t('w3.ov.k.files')}</dt><dd class="af-num">${files.length}</dd></a></div>
    <div class="wxo-kpi ${overdue ? 'is-hot' : ''}"><a class="ws-kpi__link" href="#/tasks"><dt>${t('w3.ov.k.tasks')}</dt><dd class="af-num">${openTasks}</dd></a></div>
  </dl></section>`;
  const adminLink = auth.isAdmin ? html`<a class="wxo-line wxo-line--act ws-admin-link" href="#/overview?view=studio"><span class="wxo-line__ico is-accent">${icon('admin')}</span><span class="wxo-line__main"><b>${t('w3.ov.studioSummary')}</b><small>${t('w3.ov.studioSummaryHint')}</small></span>${icon('arrowR')}</a>` : '';
  if (!snap.projects.length && !docs.length && !files.length && !tasks.length) {
    body.innerHTML = String(html`<section class="ws-start ws-start--ov">
      <span class="ws-start__ico">${icon('spark')}</span>
      <h3>${t('w3.ov.startTitle')}</h3><p>${t('w3.ov.startText')}</p>
      <ol class="ws-steps">
        <li><b>${t('w3.ov.step1')}</b><span>${t('w3.ov.step1Text')}</span><button type="button" class="wx-btn wx-btn--primary" data-create-ov="project">${icon('plus')}<span>${t('w3.c.newProject')}</span></button></li>
        <li><b>${t('w3.ov.step2')}</b><span>${t('w3.ov.step2Text')}</span><button type="button" class="wx-btn" data-create-ov="document">${wxIcon('doc')}<span>${t('w3.c.newDoc')}</span></button></li>
        <li><b>${t('w3.ov.step3')}</b><span>${t('w3.ov.step3Text')}</span><button type="button" class="wx-btn" data-create-ov="upload">${icon('upload')}<span>${t('w3.c.upload')}</span></button></li>
        <li><b>${t('w3.ov.step4')}</b><span>${t('w3.ov.step4Text')}</span><button type="button" class="wx-btn" data-create-ov="task">${wxIcon('tasks')}<span>${t('w3.c.newTask')}</span></button></li>
      </ol></section>
      ${adminLink}
      <div class="wxo-cols"><div class="wxo-main"></div><aside class="wxo-rail">${aiBox()}</aside></div>`);
    $$('[data-create-ov]', body).forEach((b) => b.addEventListener('click', () => runCreate(b.dataset.createOv)));
    bindAiBox(body);
    paintStudio(el);
    return () => ovOff?.();
  }

  // continue working: recently opened (any device) → recently changed
  const cont = recent.map((r) => ({ type: r.entity_type, row: entities.get(r.entity_type + ':' + r.entity_id), at: r.opened_at, kind: 'opened' })).filter((x) => x.row && known(x.row)).slice(0, 4);
  if (cont.length < 4) {
    const seen = new Set(cont.map((x) => x.type + ':' + x.row.id));
    sortItems([...docs.map((d) => ({ type: 'document', row: d, updated_at: d.updated_at })), ...active.map((p) => ({ type: 'project', row: p, updated_at: p.updated_at }))], 'updated')
      .forEach((x) => { if (cont.length < 4 && !seen.has(x.type + ':' + x.row.id)) { cont.push({ ...x, at: x.updated_at, kind: 'updated' }); seen.add(x.type + ':' + x.row.id); } });
  }
  const tile = (x) => { const p = x.type === 'project' ? x.row : pm.get(x.row.project_id); return html`<a class="wxo-tile" href="${hrefOf(x.type, x.row)}">
    <span class="wxo-tile__cover">${x.type === 'project' ? projectBadge(x.row, 'ws-pico--lg') : typeIcon(x.type)}</span>
    <span class="wxo-tile__body"><b>${wsTitle(x.type, x.row)}</b><small>${t('w3.types.' + x.type)}${p && x.type !== 'project' ? ' · ' + p.title : ''}</small>
      <time title="${fmtDateTime(x.at)}">${t(x.kind === 'opened' ? 'wx.ov.opened' : 'wx.ov.updated', { when: fmtRelative(x.at) })}</time></span></a>`; };
  const rowLink = (href, lead, title, sub, at) => html`<a class="ws-row" href="${href}"><span class="ws-row__main">${lead}<span class="ws-row__txt"><b>${title}</b><small>${sub}</small></span></span><time class="ws-row__meta" title="${fmtDateTime(at)}">${fmtRelative(at)}</time></a>`;
  const favItems = favRows.map((r) => ({ type: r.entity_type, row: entities.get(r.entity_type + ':' + r.entity_id) })).filter((x) => x.row && known(x.row)).slice(0, 8);

  body.innerHTML = String(html`${kpis}${adminLink}
    <section class="wxo-continue" aria-labelledby="wxo-cont-h"><h3 class="wxo-label" id="wxo-cont-h">${t('wx.ov.continue')}</h3>
      <div class="wxo-continue__row">${cont.length ? cont.map(tile) : html`<p class="wxo-note">${t('w3.ov.nothingOpened')}</p>`}</div></section>
    <div class="wxo-cols">
      <div class="wxo-main">
        <section class="wxo-sec"><header class="wxo-sec__head"><h3><span>${t('w3.ov.projects')}</span><em class="wxo-count">${active.length}</em></h3>
          <div class="wxo-sec__tools"><button type="button" class="af-link" data-create-ov="project">${icon('plus')} ${t('w3.c.newProject')}</button><a class="af-link" href="#/projects">${t('ws.allProjects')} →</a></div></header>
          ${active.length ? html`<div class="ws-pgrid ws-pgrid--ov">${sortItems(active, 'updated').slice(0, 6).map((p) => { const op = tasks.filter((x) => x.project_id === p.id && x.status !== 'done').length; return html`<a class="ws-pcard ws-pcard--mini" href="#/projects/${p.id}">
              <span class="ws-pcard__body">${projectBadge(p)}<b>${p.title}</b><small>${t('w3.pr.nTasks', { n: op })} · ${fmtRelative(p.updated_at)}</small></span></a>`; })}</div>`
            : html`<p class="wxo-note">${t('w3.ov.noActive')}</p>`}</section>
        <section class="wxo-sec"><header class="wxo-sec__head"><h3>${t('w3.ov.docs')}</h3><div class="wxo-sec__tools"><button type="button" class="af-link" data-create-ov="document">${icon('plus')} ${t('w3.c.newDoc')}</button><a class="af-link" href="#/documents">${t('w3.c.viewAll')} →</a></div></header>
          ${docs.length ? html`<div class="ws-list">${docs.slice(0, 5).map((d) => rowLink('#/documents/' + d.id, html`<span class="ws-row__ico">${typeIcon('document')}</span>`, d.title || t('w3.c.untitled'), pm.get(d.project_id)?.title || t('w3.c.noProject'), d.updated_at))}</div>`
            : html`<p class="wxo-note">${t('w3.ov.noDocs')}</p>`}</section>
        <section class="wxo-sec"><header class="wxo-sec__head"><h3>${t('wx.ov.files')}</h3><div class="wxo-sec__tools"><button type="button" class="af-link" data-create-ov="upload">${icon('upload')} ${t('common.upload')}</button><a class="af-link" href="#/files">${t('wx.ov.allFiles')} →</a></div></header>
          ${files.length ? html`<div class="ws-list">${files.slice(0, 5).map((f) => rowLink(hrefOf('file', f), html`<span class="ws-row__ico ws-row__ico--file">${fileBadge(f)}</span>`, f.name, `${fmtSize(f.size)}${f.project_id && pm.get(f.project_id) ? ' · ' + pm.get(f.project_id).title : ''}`, f.created_at))}</div>`
            : html`<p class="wxo-note">${t('w3.ov.noFiles')}</p>`}</section>
        <section class="wxo-sec wxo-activity"><header class="wxo-sec__head"><h3>${t('wx.ov.activity')}</h3><a class="af-link" href="#/recent?tab=changes">${t('w3.c.viewAll')} →</a></header>
          <ol class="wxo-feed">${activity?.length ? activityFeed(activity, { projects: pm }) : html`<li class="wxo-note">${activity ? t('w3.c.noActivity') : t('w3.c.loadError')}</li>`}</ol></section>
      </div>
      <aside class="wxo-rail">
        <section class="wxo-sec"><header class="wxo-sec__head"><h3><span>${t('w3.ov.inWork')}</span><em class="wxo-count" ${inWork.length ? '' : 'hidden'}>${inWork.length}</em></h3><a class="af-link" href="#/tasks">${t('wx.ov.allTasks')} →</a></header>
          ${inWork.length ? html`<div class="ws-list">${inWork.slice(0, 6).map((x) => rowLink('#/tasks?open=' + x.id, priorityPill(x.priority), x.title, t('w3.tk.st.' + x.status) + (pm.get(x.project_id) ? ' · ' + pm.get(x.project_id).title : ''), x.updated_at))}</div>`
            : html`<p class="wxo-note">${t('w3.ov.noInWork')}</p>`}
          <form class="wxo-addtask" data-ws-addtask><span>${icon('plus')}</span><input type="text" maxlength="300" placeholder="${t('w3.tk.quickPh')}" aria-label="${t('w3.tk.quickPh')}" /></form></section>
        <section class="wxo-sec"><header class="wxo-sec__head"><h3>${t('w3.ov.deadlines')}</h3></header>
          ${due.length ? html`<div class="ws-list">${due.map((x) => html`<a class="ws-row" href="#/tasks?open=${x.id}"><span class="ws-row__main">${priorityPill(x.priority)}<span class="ws-row__txt"><b>${x.title}</b><small>${pm.get(x.project_id)?.title || t('w3.c.noProject')}</small></span></span><time class="ws-due ws-due--${dueState(x)}">${fmtDate(localDay(x.due_date), { day: 'numeric', month: 'short' })}</time></a>`)}</div>`
            : html`<p class="wxo-note">${t('w3.ov.noDeadlines')}</p>`}</section>
        <section class="wxo-sec"><header class="wxo-sec__head"><h3>${t('w3.c.favorites')}</h3><a class="af-link" href="#/favorites">${t('w3.c.viewAll')} →</a></header>
          ${favItems.length ? html`<div class="ws-list">${favItems.map((x) => rowLink(hrefOf(x.type, x.row), x.type === 'project' ? projectBadge(x.row) : html`<span class="ws-row__ico">${typeIcon(x.type)}</span>`, wsTitle(x.type, x.row), t('w3.types.' + x.type), x.row.updated_at || x.row.created_at))}</div>`
            : html`<p class="wxo-note">${t('w3.ov.noFavs')}</p>`}</section>
        ${aiBox()}
      </aside>
    </div>`);
  $$('[data-create-ov]', body).forEach((b) => b.addEventListener('click', () => runCreate(b.dataset.createOv)));
  bindAiBox(body);
  $('[data-ws-addtask]', body)?.addEventListener('submit', async (e) => {
    e.preventDefault(); const inp = $('input', e.currentTarget); const title = inp.value.trim(); if (!title) return;
    try { await WS.createTask({ title, status: 'in_progress' }); inp.value = ''; toast(t('w3.tk.created'), 'ok', 1400); } catch (err) { toast(t(err.i18n || 'errors.generic'), 'err'); }
  });
  paintStudio(el);
  return () => ovOff?.();
}
let ovOff = null;

/** Studio orders: actions that wait for the client (render approvals, replies) — shown only when there are any. */
async function paintStudio(el) {
  const box = $('[data-studio]', el); if (!box || auth.isAdmin) return;
  const [rUnread, rThreadsUnread, rRounds, rProjects] = await Promise.allSettled([
    listUnreadNotifications(200), unreadThreadIds(),
    supabase.from('review_rounds').select('id').eq('status', 'pending').then((r) => { if (r.error) throw r.error; return new Set(r.data.map((x) => x.id)); }),
    listProjects(),
  ]);
  if (!el.isConnected || rUnread.status !== 'fulfilled') return;
  const projects = settled(rProjects);
  const { items, stale } = attentionItems(rUnread.value, {
    unreadThreadIds: settled(rThreadsUnread), pendingRoundIds: settled(rRounds), projectIds: projects ? new Set(projects.map((p) => p.id)) : null,
  });
  if (stale.length) markNotificationsRead(stale).then(({ error }) => { if (!error) refreshNotifications(); });
  if (!items.length && !(projects || []).some(isActive)) { box.innerHTML = ''; return; }
  box.innerHTML = String(html`<section class="wxo-sec ws-studio"><header class="wxo-sec__head"><h3><span>${t('w3.ov.studio')}</span>${items.length ? html`<em class="wxo-count">${items.length}</em>` : ''}</h3><a class="af-link" href="#/orders">${t('w3.pr.orders')} →</a></header>
    ${items.length ? html`<div class="wxo-lines">${items.slice(0, 4).map((n) => html`<button type="button" class="wxo-line wxo-line--act" data-nid="${n.id}"><span class="wxo-line__ico is-accent">${icon(n.type === 'message' ? 'messages' : 'image')}</span>
      <span class="wxo-line__main"><b>${t('ws.att.' + n.type)}</b><small>${attentionSub(n)}</small></span><time>${fmtRelative(n.created_at)}</time></button>`)}</div>`
      : html`<p class="wxo-note wxo-note--ok">${icon('check')}<span>${t('ws.allClear')}</span></p>`}</section>`);
  $$('[data-nid]', box).forEach((b) => b.addEventListener('click', async () => {
    const n = items.find((x) => x.id === b.dataset.nid);
    const { error } = await markNotificationsRead([n.id]);
    if (!error) refreshNotifications();
    openNotifLink(n);
  }));
}
const wsTitle = (type, row) => (type === 'file' || type === 'folder' ? row.name : row.title) || t('w3.c.untitled');

function attentionSub(n) {
  const p = n.payload || {};
  const no = p.number ? projectNo(p.number) : '';
  return [no, p.title || p.subject || ''].filter(Boolean).join(' · ') || notifText(n);
}

// =====================================================================
// ADMIN — studio summary (no client lists, no client wording)
// =====================================================================
const ADMIN_KPIS = ['new_requests', 'unanswered', 'active_projects', 'done_projects', 'new_users_7d', 'users_total', 'ai_requests_today'];

async function renderAdmin(el) {
  const name = firstName(auth.profile, auth.user?.email);
  el.innerHTML = String(html`
  <div class="wxo wxo--admin">
    ${welcome(`${t(greetingKey(new Date().getHours()), { name })} · ${t('ws.adminRole')}`)}
    <section class="wxo-kpis" aria-label="${t('ws.adminSummary')}">
      <dl class="wxo-kpis__row" data-kpis>${Array.from({ length: 4 }, () => html`<div class="af-skel wxo-skel-kpi"></div>`)}</dl>
      <p class="wxo-note" data-week></p>
    </section>
    ${quickCreate()}

    <div class="wxo-cols">
      <div class="wxo-main">
        <section class="wxo-sec">
          <header class="wxo-sec__head"><h3>${t('ws.adminRequests')}</h3><a class="af-link" href="admin.html#/projects">${t('ws.allProjects')} →</a></header>
          <div data-requests>${skelRows()}</div>
        </section>
        <section class="wxo-sec">
          <header class="wxo-sec__head"><h3>${t('ws.adminUnanswered')}</h3><a class="af-link" href="admin.html#/messages">${t('ws.openAdminMessages')} →</a></header>
          <div data-unanswered>${skelRows(2)}</div>
        </section>
      </div>
      <aside class="wxo-rail">
        <section class="wxo-sec wxo-admin-go">
          <a class="wxo-line wxo-line--act" href="#/overview"><span class="wxo-line__ico">${icon('projects')}</span><span class="wxo-line__main"><b>${t('w3.ov.myWorkspace')}</b><small>${t('w3.ov.myWorkspaceHint')}</small></span>${icon('arrowR')}</a>
          <a class="wxo-line wxo-line--act" href="admin.html"><span class="wxo-line__ico is-accent">${icon('admin')}</span><span class="wxo-line__main"><b>${t('ws.openAdmin')}</b><small>${t('wx.space.adminHint')}</small></span>${icon('arrowR')}</a>
        </section>
        ${aiBox()}
        <section class="wxo-sec wxo-activity">
          <header class="wxo-sec__head"><h3>${t('ws.adminEvents')}</h3><a class="af-link" href="#/notifications">${t('ws.allEvents')} →</a></header>
          <ol class="wxo-feed" data-activity><li class="af-skel af-skel-row"></li></ol>
        </section>
      </aside>
    </div>
  </div>`);
  bindShared(el);

  const [rStats, rAct, rReq, rUn, rNotifs] = await Promise.allSettled([
    supabase.rpc('admin_stats').then((r) => { if (r.error) throw r.error; return r.data; }),
    supabase.rpc('admin_activity', { p_days: 7 }).then((r) => { if (r.error) throw r.error; return r.data; }),
    supabase.from('projects').select('id,number,title,status,client_id,created_at').order('created_at', { ascending: false }).limit(6).then((r) => { if (r.error) throw r.error; return r.data; }),
    supabase.from('threads').select('id,subject,last_message_at,client_id').eq('status', 'open').eq('last_from_admin', false).order('last_message_at', { ascending: false }).limit(6).then((r) => { if (r.error) throw r.error; return r.data; }),
    listNotifications(12),
  ]);
  if (!el.isConnected) return undefined;

  // KPIs (admin_stats)
  const stats = settled(rStats);
  $('[data-kpis]', el).innerHTML = stats ? String(html`${ADMIN_KPIS.map((k) => html`<div class="wxo-kpi ${['new_requests', 'unanswered'].includes(k) && stats[k] > 0 ? 'is-hot' : ''}"><dt>${t('ws.kpi.' + k)}</dt><dd class="af-num">${stats[k] ?? 0}</dd></div>`)}`) : String(errRow());

  // last 7 days (admin_activity)
  const act = settled(rAct);
  if (act) {
    const sum = (k) => act.reduce((a, r) => a + Number(r[k] || 0), 0);
    $('[data-week]', el).textContent = t('ws.week', { projects: sum('projects'), messages: sum('messages'), users: sum('users'), ai: sum('ai') });
  }

  // client names for requests and threads (admin may read all profiles via RLS)
  const reqs = settled(rReq); const un = settled(rUn);
  const ids = [...new Set([...(reqs || []), ...(un || [])].map((x) => x.client_id).filter(Boolean))];
  let who = {};
  if (ids.length) {
    const { data } = await supabase.from('profiles').select('id,full_name,email').in('id', ids);
    who = Object.fromEntries((data || []).map((p) => [p.id, p.full_name || p.email || '—']));
  }
  if (!el.isConnected) return undefined;

  const rBox = $('[data-requests]', el);
  if (!reqs) rBox.innerHTML = String(errRow());
  else if (!reqs.length) rBox.innerHTML = String(html`<p class="wxo-note">${t('ws.adminNoRequests')}</p>`);
  else {
    rBox.innerHTML = String(html`<div class="wxo-plist" role="list">${reqs.map((p) => html`<div class="wxo-prow" role="listitem">
      <a class="wxo-prow__link" href="admin.html#/projects/${p.id}">
        <span class="wxo-prow__ico">${icon('projects')}</span>
        <span class="wxo-prow__main"><b>${p.title}</b><small>${projectNo(p.number)}</small></span>
        <span class="wxo-prow__svc">${who[p.client_id] || '—'}</span>
        <span class="af-pill af-pill--${p.status}">${t('status.' + p.status)}</span>
        <time class="wxo-prow__time" title="${fmtDateTime(p.created_at)}">${fmtRelative(p.created_at)}</time>
      </a></div>`)}</div>`);
  }

  const uBox = $('[data-unanswered]', el);
  if (!un) uBox.innerHTML = String(errRow());
  else uBox.innerHTML = un.length ? String(html`<div class="wxo-lines">${un.map((th) => html`<a class="wxo-line" href="admin.html#/messages/${th.id}"><span class="wxo-line__ico is-accent">${icon('messages')}</span>
      <span class="wxo-line__main"><b>${th.subject}</b><small>${who[th.client_id] || '—'}</small></span><time>${fmtRelative(th.last_message_at)}</time></a>`)}</div>`)
    : String(html`<p class="wxo-note wxo-note--ok">${icon('check')}<span>${t('ws.adminAllAnswered')}</span></p>`);

  // owner's own events (admin notifications, admin wording via notifText; links open AF Admin)
  const notifs = settled(rNotifs);
  $('[data-activity]', el).innerHTML = notifs?.length ? String(html`${notifs.slice(0, 8).map((n) => html`<li>
      <span class="wxo-feed__dot"></span>
      <span class="wxo-feed__txt">${n.link ? html`<a href="${n.link.startsWith('admin.html') || n.link.startsWith('#/') ? n.link : '#/notifications'}">${notifText(n)}</a>` : html`<span>${notifText(n)}</span>`}</span>
      <time>${fmtRelative(n.created_at)}</time></li>`)}`)
    : String(html`<li class="wxo-note">${notifs ? t('ws.noActivity') : t('ws.loadError')}</li>`);
  return undefined;
}
