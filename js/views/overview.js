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
import { html, icon, fmtRelative, fmtDateTime, fmtSize, projectNo, toast, $, $$ } from '../core/ui.js';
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

export async function render(el) {
  return auth.isAdmin ? renderAdmin(el) : renderClient(el);
}

// =====================================================================
// CLIENT
// =====================================================================
async function renderClient(el) {
  const uid = auth.user.id;
  const name = firstName(auth.profile, auth.user?.email);
  const view = getPreferences().workspace.projects_view === 'list' ? 'list' : 'grid';
  el.innerHTML = String(html`
  <div class="wxo">
    ${welcome(t(greetingKey(new Date().getHours()), { name }))}
    ${quickCreate()}

    <section class="wxo-continue" aria-labelledby="wxo-cont-h">
      <h3 class="wxo-label" id="wxo-cont-h">${t('wx.ov.continue')}</h3>
      <div class="wxo-continue__row" data-continue>${Array.from({ length: 3 }, () => html`<div class="af-skel wxo-skel-tile"></div>`)}</div>
    </section>

    <div class="wxo-cols">
      <div class="wxo-main">
        <section class="wxo-sec wxo-projects" aria-labelledby="wxo-pr-h">
          <header class="wxo-sec__head">
            <h3 id="wxo-pr-h"><span>${t('wx.ov.projects')}</span><em class="wxo-count" data-pr-count hidden></em></h3>
            <div class="wxo-sec__tools">
              <div class="af-seg" role="group" aria-label="${t('wx.ov.view')}">
                <button type="button" data-view="grid" class="${view === 'grid' ? 'is-on' : ''}" aria-pressed="${view === 'grid'}" aria-label="${t('sc.view.grid')}">${wxIcon('grid')}</button>
                <button type="button" data-view="list" class="${view === 'list' ? 'is-on' : ''}" aria-pressed="${view === 'list'}" aria-label="${t('sc.view.list')}">${wxIcon('list')}</button>
              </div>
              <a class="af-link" href="#/projects">${t('ws.allProjects')} →</a>
            </div>
          </header>
          <div data-projects>${skelRows()}</div>
        </section>

        <section class="wxo-sec wxo-files" aria-labelledby="wxo-fl-h">
          <header class="wxo-sec__head"><h3 id="wxo-fl-h">${t('wx.ov.files')}</h3>
            <div class="wxo-sec__tools"><button type="button" class="af-link" data-create-ov="upload">${icon('upload')} ${t('common.upload')}</button><a class="af-link" href="#/files">${t('wx.ov.allFiles')} →</a></div></header>
          <div data-files>${skelRows(2)}</div>
        </section>

        <section class="wxo-sec wxo-activity" aria-labelledby="wxo-act-h">
          <header class="wxo-sec__head"><h3 id="wxo-act-h">${t('wx.ov.activity')}</h3><a class="af-link" href="#/notifications">${t('ws.allEvents')} →</a></header>
          <ol class="wxo-feed" data-activity><li class="af-skel af-skel-row"></li></ol>
        </section>
      </div>

      <aside class="wxo-rail">
        <section class="wxo-sec wxo-tasks" aria-labelledby="wxo-tk-h">
          <header class="wxo-sec__head"><h3 id="wxo-tk-h"><span>${t('wx.ov.tasks')}</span><em class="wxo-count" data-att-count hidden></em></h3><a class="af-link" href="#/tasks">${t('wx.ov.allTasks')} →</a></header>
          <div data-attention>${skelRows(1)}</div>
          <div data-draft></div>
          <div class="wxo-mytasks" data-mytasks></div>
          <form class="wxo-addtask" data-addtask><span>${icon('plus')}</span><input type="text" maxlength="200" placeholder="${t('wx.tasks.addPh')}" aria-label="${t('wx.tasks.addPh')}" /></form>
        </section>
        ${aiBox()}
      </aside>
    </div>
  </div>`);
  bindShared(el);

  const [rProjects, rServices, rNotifs, rThreads, rFiles, rDraft] = await Promise.allSettled([
    listProjects(), getServices(), listNotifications(30), listThreads(), listFiles(), getDraft(),
  ]);
  if (!el.isConnected) return undefined;
  const projects = settled(rProjects) ? byUpdated(rProjects.value) : null;
  const svc = settled(rServices) ? Object.fromEntries(rServices.value.map((s) => [s.id, s])) : {};
  const notifications = settled(rNotifs);
  const threads = settled(rThreads) || [];
  const files = settled(rFiles);
  const covers = projects?.length ? await projectCovers(projects.slice(0, 12)).catch(() => ({})) : {};
  if (!el.isConnected) return undefined;

  // ------------------------------------------------ continue working (recently opened on this device → recently updated)
  const cBox = $('[data-continue]', el);
  if (!projects) cBox.innerHTML = String(errRow());
  else if (!projects.length) {
    cBox.innerHTML = String(html`<div class="wxo-start">
      <div><b>${t('wx.ov.startTitle')}</b><p>${t('wx.ov.startText')}</p></div>
      <div class="wxo-start__acts"><a class="wx-btn wx-btn--primary" href="#/builder">${icon('plus')}<span>${t('wx.ov.startProject')}</span></a>
        <a class="wx-btn" href="#/ai">${icon('ai')}<span>${t('wx.ov.startAi')}</span></a></div></div>`);
  } else {
    const items = continueList(projects, getVisits(uid), 4);
    cBox.innerHTML = String(html`${items.map(({ p, at, kind }) => html`<a class="wxo-tile" href="#/projects/${p.id}">
      <span class="wxo-tile__cover">${covers[p.id] ? html`<img src="${covers[p.id]}" alt="" loading="lazy" />` : html`<span class="wxo-tile__no">${projectNo(p.number).slice(-3)}</span>`}</span>
      <span class="wxo-tile__body"><b>${p.title}</b><small><span class="wx-dot wx-st--${p.status}"></span>${t('status.' + p.status)}</small>
        <time title="${fmtDateTime(at)}">${t(kind === 'opened' ? 'wx.ov.opened' : 'wx.ov.updated', { when: fmtRelative(at) })}</time></span></a>`)}`);
  }

  // ------------------------------------------------ projects (grid / list, pin)
  const pBox = $('[data-projects]', el);
  let curView = view;
  const paintProjects = () => {
    if (!projects) { pBox.innerHTML = String(errRow()); return; }
    const cnt = $('[data-pr-count]', el); cnt.hidden = !projects.length; cnt.textContent = String(projects.length);
    if (!projects.length) {
      pBox.innerHTML = String(html`<div class="wxo-empty">${icon('projects')}<b>${t('ws.noProjects')}</b><p>${t('wx.ov.noProjectsText')}</p><a class="wx-btn" href="#/builder">${icon('plus')}<span>${t('ws.newProject')}</span></a></div>`);
      return;
    }
    const pins = new Set(getPins(uid));
    const list = [...projects].sort((a, b) => (pins.has(b.id) - pins.has(a.id))).slice(0, curView === 'grid' ? 6 : 8);
    const pinBtn = (p) => html`<button type="button" class="wxo-pin ${pins.has(p.id) ? 'is-on' : ''}" data-pin="${p.id}" aria-pressed="${pins.has(p.id)}" aria-label="${t(pins.has(p.id) ? 'wx.pin.off' : 'wx.pin.on')}" title="${t(pins.has(p.id) ? 'wx.pin.off' : 'wx.pin.on')}">${wxIcon(pins.has(p.id) ? 'starFill' : 'star')}</button>`;
    pBox.innerHTML = curView === 'grid'
      ? String(html`<div class="wxo-pgrid">${list.map((p) => html`<article class="wxo-pcard">
          <a class="wxo-pcard__link" href="#/projects/${p.id}">
            <span class="wxo-pcard__cover">${covers[p.id] ? html`<img src="${covers[p.id]}" alt="" loading="lazy" />` : html`<span class="wxo-pcard__ph">${icon('projects')}</span>`}</span>
            <span class="wxo-pcard__body"><b>${p.title}</b><small>${projectNo(p.number)} · ${loc(svc[p.service_id], 'title') || t('wx.ov.noService')}</small>
              <span class="wxo-pcard__meta"><span class="af-pill af-pill--${p.status}">${t('status.' + p.status)}</span><time title="${fmtDateTime(p.updated_at)}">${fmtRelative(p.updated_at || p.created_at)}</time></span></span>
          </a>${pinBtn(p)}</article>`)}</div>`)
      : String(html`<div class="wxo-plist" role="list">${list.map((p) => html`<div class="wxo-prow" role="listitem">
          ${pinBtn(p)}
          <a class="wxo-prow__link" href="#/projects/${p.id}">
            <span class="wxo-prow__ico">${covers[p.id] ? html`<img src="${covers[p.id]}" alt="" loading="lazy" />` : icon('projects')}</span>
            <span class="wxo-prow__main"><b>${p.title}</b><small>${projectNo(p.number)}</small></span>
            <span class="wxo-prow__svc">${loc(svc[p.service_id], 'title') || '—'}</span>
            <span class="af-pill af-pill--${p.status}">${t('status.' + p.status)}</span>
            <time class="wxo-prow__time" title="${fmtDateTime(p.updated_at)}">${fmtRelative(p.updated_at || p.created_at)}</time>
          </a></div>`)}</div>`);
    $$('[data-pin]', pBox).forEach((b) => b.addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation();
      const on = togglePin(uid, b.dataset.pin);
      toast(t(on ? 'wx.pin.added' : 'wx.pin.removed'), 'ok', 1600);
    }));
  };
  paintProjects();
  $$('[data-view]', el).forEach((b) => b.addEventListener('click', async () => {
    const v = b.dataset.view; if (v === curView) return;
    curView = v;
    $$('[data-view]', el).forEach((x) => { const on = x.dataset.view === v; x.classList.toggle('is-on', on); x.setAttribute('aria-pressed', String(on)); });
    paintProjects();
    try { await savePreferences('workspace', { projects_view: v }); } catch (_) { /* shown for this visit; Settings reports sync problems */ }
  }));

  // ------------------------------------------------ recent files
  const fBox = $('[data-files]', el);
  if (!files) fBox.innerHTML = String(errRow());
  else if (!files.length) {
    fBox.innerHTML = String(html`<div class="wxo-empty wxo-empty--row">${icon('upload')}<div><b>${t('wx.ov.noFiles')}</b><p>${t('wx.ov.noFilesText')}</p></div><button type="button" class="wx-btn" data-create-ov="upload">${t('common.upload')}</button></div>`);
    $$('[data-create-ov]', fBox).forEach((b) => b.addEventListener('click', () => runCreate(b.dataset.createOv)));
  } else {
    const top = files.slice(0, 6);
    const pmap = Object.fromEntries((projects || []).map((p) => [p.id, p.title]));
    const thumbs = await signedUrls('project-files', top.filter((f) => f.mime?.startsWith('image/')).map((f) => f.path)).catch(() => ({}));
    if (!el.isConnected) return undefined;
    fBox.innerHTML = String(html`<div class="wxo-lines">${top.map((f) => html`<a class="wxo-line" href="${f.project_id ? `#/projects/${f.project_id}?tab=files` : '#/files'}">
      <span class="wxo-line__ico">${thumbs[f.path] ? html`<img src="${thumbs[f.path]}" alt="" loading="lazy" />` : ico(FILE_ICON(f))}</span>
      <span class="wxo-line__main"><b>${f.name}</b><small>${t('files.kinds.' + f.kind)} · ${fmtSize(f.size)}${f.project_id && pmap[f.project_id] ? ' · ' + pmap[f.project_id] : ''}</small></span>
      <time title="${fmtDateTime(f.created_at)}">${fmtRelative(f.created_at)}</time></a>`)}</div>`);
  }

  // ------------------------------------------------ next actions (state-checked, exact) + draft + own tasks
  const paintAttention = async () => {
    const aBox = $('[data-attention]', el); if (!aBox) return;
    const [rUnread, rThreadsUnread, rRounds] = await Promise.allSettled([
      listUnreadNotifications(200), unreadThreadIds(),
      supabase.from('review_rounds').select('id').eq('status', 'pending').then((r) => { if (r.error) throw r.error; return new Set(r.data.map((x) => x.id)); }),
    ]);
    if (!el.isConnected) return;
    if (rUnread.status !== 'fulfilled') { aBox.innerHTML = String(errRow()); return; }
    const { items, stale } = attentionItems(rUnread.value, {
      unreadThreadIds: settled(rThreadsUnread), pendingRoundIds: settled(rRounds), projectIds: projects ? new Set(projects.map((p) => p.id)) : null,
    });
    // notifications whose subject is already handled (thread read, render decided) or deleted → mark read
    if (stale.length) markNotificationsRead(stale).then(({ error }) => { if (!error) refreshNotifications(); });
    const cnt = $('[data-att-count]', el); cnt.hidden = !items.length; cnt.textContent = String(items.length);
    const shown = items.slice(0, 4);
    aBox.innerHTML = shown.length ? String(html`<div class="wxo-lines">${shown.map((n) => html`
      <button type="button" class="wxo-line wxo-line--act" data-nid="${n.id}"><span class="wxo-line__ico is-accent">${icon(n.type === 'message' ? 'messages' : 'image')}</span>
        <span class="wxo-line__main"><b>${t('ws.att.' + n.type)}</b><small>${attentionSub(n)}</small></span><time>${fmtRelative(n.created_at)}</time></button>`)}</div>
      ${items.length > shown.length ? html`<a class="af-link wxo-more" href="#/tasks">${t('ws.attMore', { n: items.length - shown.length })} →</a>` : ''}`)
      : String(html`<p class="wxo-note wxo-note--ok">${icon('check')}<span>${t('ws.allClear')}</span></p>`);
    $$('[data-nid]', aBox).forEach((b) => b.addEventListener('click', async () => {
      const n = items.find((x) => x.id === b.dataset.nid);
      const { error } = await markNotificationsRead([n.id]);
      if (!error) refreshNotifications();
      openNotifLink(n);
    }));
    paintGreeting(items.length);
  };
  const paintGreeting = (attention) => {
    if (!projects) return;
    const active = projects.filter(isActive).length;
    const bits = [t(greetingKey(new Date().getHours()), { name })];
    if (active) bits.push(t('ws.activeN', { n: active }));
    if (attention) bits.push(t('ws.attentionN', { n: attention }));
    const g = $('[data-greet]', el); if (g) g.textContent = bits.join(' · ');
  };
  const draft = settled(rDraft);
  if (draft && Object.keys(draft).length) {
    $('[data-draft]', el).innerHTML = String(html`<a class="wxo-line wxo-line--act" href="#/builder"><span class="wxo-line__ico">${icon('builder')}</span>
      <span class="wxo-line__main"><b>${t('wx.tasks.draft')}</b><small>${t('wx.tasks.draftText')}</small></span>${icon('arrowR')}</a>`);
  }
  const paintMyTasks = () => {
    const box = $('[data-mytasks]', el); if (!box) return;
    const open = getTasks(uid).filter((x) => !x.done).slice(0, 4);
    box.innerHTML = open.length ? String(html`<p class="wxo-label">${t('wx.tasks.mine')}</p>${open.map((x) => html`<label class="wxo-check"><input type="checkbox" data-task="${x.id}" /><span>${x.text}</span></label>`)}`) : '';
    $$('[data-task]', box).forEach((c) => c.addEventListener('change', () => { toggleTask(uid, c.dataset.task); toast(t('wx.tasks.doneToast'), 'ok', 1400); }));
  };
  paintMyTasks();
  $('[data-addtask]', el).addEventListener('submit', (e) => {
    e.preventDefault(); const inp = $('input', e.currentTarget);
    if (addTask(uid, inp.value)) inp.value = '';
  });
  await paintAttention();
  if (!el.isConnected) return undefined;

  // ------------------------------------------------ activity (sender-aware)
  const feed = buildActivity({ notifications: (notifications || []).filter((n) => n.type !== 'new_user'), threads, files: files || [] }, 8);
  $('[data-activity]', el).innerHTML = feed.length ? String(html`${feed.map((i) => html`<li>
      <span class="wxo-feed__dot"></span>
      <span class="wxo-feed__txt">${i.kind === 'notif' ? html`<span>${notifText(i.n)}</span>` : i.kind === 'thread' ? html`<a href="#/messages/${i.th.id}">${t(i.key, { subject: i.th.subject })}</a>` : html`<span>${t('ws.actFile', { name: i.f.name })}</span>`}</span>
      <time title="${fmtDateTime(i.at)}">${fmtRelative(i.at)}</time>
    </li>`)}`) : String(html`<li class="wxo-note">${notifications ? t('ws.noActivity') : t('ws.loadError')}</li>`);

  // keep blocks in sync with changes made elsewhere (thread opened, pins, quick tasks)
  let timer = 0;
  const onNotifs = () => { clearTimeout(timer); timer = setTimeout(() => paintAttention(), 300); };
  const onPins = () => paintProjects();
  window.addEventListener('af:notifications', onNotifs);
  window.addEventListener('af:pins', onPins);
  window.addEventListener('af:tasks', paintMyTasks);
  return () => {
    clearTimeout(timer);
    window.removeEventListener('af:notifications', onNotifs);
    window.removeEventListener('af:pins', onPins);
    window.removeEventListener('af:tasks', paintMyTasks);
  };
}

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
