// =====================================================================
// AF STUDIO — Рабочее пространство (#/overview)
// Phase 1A: two clearly separated views.
//  • Client: own projects, things that need the client's action, own activity.
//  • Admin:  real studio summary from admin_stats / admin_activity, latest requests of all clients,
//            unanswered threads and the owner's own events — links lead to AF Admin.
// Every row comes from Supabase through RLS-protected queries / existing RPCs.
// =====================================================================
import { t, loc } from '../core/i18n.js';
import { html, icon, fmtRelative, fmtDateTime, projectNo, bindRowLinks, $, $$ } from '../core/ui.js';
import { auth } from '../core/auth.js';
import { supabase } from '../lib/supabase.js';
import {
  listProjects, getServices, getFavorites, getPortfolio, withMedia, projectCovers, listThreads, listNotifications,
  listUnreadNotifications, unreadThreadIds, countUnreadMessages, listFiles, markNotificationsRead,
} from '../core/api.js';
import { notifText, openNotifLink, refreshNotifications } from '../app/shell.js';
import { openSettingsCenter } from '../components/settings-center.js';
import { navigate } from '../core/router.js';
import {
  isActive, firstName, greetingKey, byUpdated, needsAttention, attentionItems, buildActivity, ATTENTION_TYPES,
} from '../core/workspace.js';

export { isActive, firstName, greetingKey, byUpdated, needsAttention, buildActivity, ATTENTION_TYPES };

const errRow = () => html`<p class="ws-note">${t('ws.loadError')} <button type="button" class="af-link" data-reload>${t('common.retry')}</button></p>`;
const skelRows = (n = 3) => html`${Array.from({ length: n }, () => html`<div class="af-skel af-skel-row"></div>`)}`;
const settled = (r) => (r.status === 'fulfilled' ? r.value : null);

export async function render(el) {
  return auth.isAdmin ? renderAdmin(el) : renderClient(el);
}

// =====================================================================
// CLIENT
// =====================================================================
async function renderClient(el) {
  const name = firstName(auth.profile, auth.user?.email);
  el.innerHTML = String(html`
  <div class="ws">
    <header class="af-page-head">
      <div><h2>${t('ws.title')}</h2><p data-greet>${t(greetingKey(new Date().getHours()), { name })}</p></div>
      <div class="af-row">
        <a class="af-btn af-btn--primary" href="#/builder">${icon('plus')}<span>${t('ws.newProject')}</span></a>
        <a class="af-btn" href="#/ai">${icon('ai')}<span>AF AI</span></a>
      </div>
    </header>

    <div class="ws-grid">
      <section class="ws-projects">
        <div class="af-section__head"><h3>${t('ws.recentProjects')}</h3><a class="af-link" href="#/projects">${t('ws.allProjects')} →</a></div>
        <div data-projects>${skelRows()}</div>
      </section>
      <section class="ws-attention">
        <div class="af-section__head"><h3>${t('ws.attention')}</h3><span class="af-badge" data-att-count hidden></span></div>
        <div data-attention>${skelRows(1)}</div>
      </section>
    </div>

    <div class="ws-grid ws-grid--3">
      <section class="ws-activity">
        <div class="af-section__head"><h3>${t('ws.activity')}</h3><a class="af-link" href="#/notifications">${t('ws.allEvents')} →</a></div>
        <ol class="ws-feed" data-activity><li class="af-skel af-skel-row"></li></ol>
      </section>
      <section class="ws-favs">
        <div class="af-section__head"><h3>${t('nav.favorites')}</h3><a class="af-link" href="#/favorites">${t('common.viewAll')} →</a></div>
        <div data-favs><div class="af-skel" style="height:96px"></div></div>
      </section>
      <section class="ws-quick">
        <div class="af-section__head"><h3>${t('ws.quick')}</h3></div>
        <nav class="ov-list">
          <a href="#/portfolio">${icon('portfolio')}<span class="ov-list__main"><b>${t('nav.portfolio')}</b></span></a>
          <a href="#/messages">${icon('messages')}<span class="ov-list__main"><b>${t('nav.messages')}</b></span><em class="af-badge" data-unread hidden></em></a>
          <a href="#/files">${icon('files')}<span class="ov-list__main"><b>${t('nav.files')}</b></span></a>
          <a href="#/lab">${icon('lab')}<span class="ov-list__main"><b>${t('nav.lab')}</b></span></a>
          <a href="#/settings" data-settings>${icon('settings')}<span class="ov-list__main"><b>${t('nav.settings')}</b></span></a>
        </nav>
      </section>
    </div>
  </div>`);
  $('[data-settings]', el).addEventListener('click', (e) => { e.preventDefault(); openSettingsCenter(); });
  bindReload(el);

  const [rProjects, rServices, rFavs, rNotifs, rThreads, rFiles, rPortfolio] = await Promise.allSettled([
    listProjects(), getServices(), getFavorites(), listNotifications(30), listThreads(), listFiles(), getPortfolio(),
  ]);
  if (!el.isConnected) return undefined;
  const projects = settled(rProjects) ? byUpdated(rProjects.value) : null;
  const svc = settled(rServices) ? Object.fromEntries(rServices.value.map((s) => [s.id, s])) : {};
  const notifications = settled(rNotifs);
  const threads = settled(rThreads) || [];

  // ------------------------------------------------ recent projects (database table)
  const pBox = $('[data-projects]', el);
  if (!projects) pBox.innerHTML = String(errRow());
  else if (!projects.length) {
    pBox.innerHTML = String(html`<div class="ws-empty"><p>${t('ws.noProjects')}</p><a class="af-btn" href="#/builder">${icon('plus')}<span>${t('ws.newProject')}</span></a></div>`);
  } else {
    const list = projects.slice(0, 6);
    const covers = await projectCovers(list).catch(() => ({}));
    if (!el.isConnected) return undefined;
    pBox.innerHTML = String(html`<table class="dbt">
      <thead><tr><th>${t('ws.colName')}</th><th class="dbt-hide-s">${t('ws.colType')}</th><th>${t('ws.colStatus')}</th><th class="dbt-hide-s">${t('ws.colUpdated')}</th></tr></thead>
      <tbody>${list.map((p) => html`<tr data-href="#/projects/${p.id}">
        <td><a class="dbt-title" href="#/projects/${p.id}">${covers[p.id] ? html`<img src="${covers[p.id]}" alt="" loading="lazy" />` : html`<span class="dbt-ico">${icon('projects')}</span>`}<span><b>${p.title}</b><small>${projectNo(p.number)}</small></span></a></td>
        <td class="dbt-hide-s af-muted">${loc(svc[p.service_id], 'title') || '—'}</td>
        <td><span class="af-pill af-pill--${p.status}">${t('status.' + p.status)}</span></td>
        <td class="dbt-hide-s af-muted" title="${fmtDateTime(p.updated_at)}">${fmtRelative(p.updated_at || p.created_at)}</td></tr>`)}</tbody></table>`);
    bindRowLinks(pBox);
  }

  // ------------------------------------------------ needs attention (state-checked, exact)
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
    const shown = items.slice(0, 5);
    aBox.innerHTML = shown.length ? String(html`<div class="ov-list">${shown.map((n) => html`
      <button type="button" class="ws-att" data-nid="${n.id}">${icon(n.type === 'message' ? 'messages' : 'image')}
        <span class="ov-list__main"><b>${t('ws.att.' + n.type)}</b><small>${attentionSub(n)}</small></span><time>${fmtRelative(n.created_at)}</time></button>`)}</div>
      ${items.length > shown.length ? html`<a class="af-link ws-more-link" href="#/notifications">${t('ws.attMore', { n: items.length - shown.length })} →</a>` : ''}`)
      : String(html`<p class="ws-note">${t('ws.allClear')}</p>`);
    $$('[data-nid]', aBox).forEach((b) => b.addEventListener('click', async () => {
      const n = items.find((x) => x.id === b.dataset.nid);
      const { error } = await markNotificationsRead([n.id]);
      if (!error) refreshNotifications();
      openNotifLink(n);
    }));
  };
  await paintAttention();
  if (!el.isConnected) return undefined;

  // greeting line with exact counters
  if (projects) {
    const active = projects.filter(isActive).length;
    const unread = Number($('[data-att-count]', el)?.textContent || 0);
    const bits = [t(greetingKey(new Date().getHours()), { name })];
    if (active) bits.push(t('ws.activeN', { n: active }));
    if (unread) bits.push(t('ws.attentionN', { n: unread }));
    $('[data-greet]', el).textContent = bits.join(' · ');
  }

  // ------------------------------------------------ activity (sender-aware)
  const feed = buildActivity({ notifications: (notifications || []).filter((n) => n.type !== 'new_user'), threads, files: settled(rFiles) || [] }, 6);
  $('[data-activity]', el).innerHTML = feed.length ? String(html`${feed.map((i) => html`<li>
      <time>${fmtRelative(i.at)}</time>
      ${i.kind === 'notif' ? html`<span>${notifText(i.n)}</span>` : i.kind === 'thread' ? html`<a href="#/messages/${i.th.id}">${t(i.key, { subject: i.th.subject })}</a>` : html`<span>${t('ws.actFile', { name: i.f.name })}</span>`}
    </li>`)}`) : String(html`<li class="ws-note">${notifications ? t('ws.noActivity') : t('ws.loadError')}</li>`);

  // ------------------------------------------------ favourites
  const fBox = $('[data-favs]', el);
  if (!settled(rFavs) || !settled(rPortfolio)) fBox.innerHTML = String(errRow());
  else {
    const favs = rFavs.value;
    const items = rPortfolio.value.filter((p) => favs.has(p.id)).slice(0, 3);
    if (!items.length) fBox.innerHTML = String(html`<p class="ws-note">${t('ws.noFavs')} <a class="af-link" href="#/portfolio">${t('nav.portfolio')} →</a></p>`);
    else {
      const withUrls = await withMedia(items).catch(() => items);
      if (!el.isConnected) return undefined;
      fBox.innerHTML = String(html`<div class="ws-thumbs">${withUrls.map((p) => html`<a href="#/portfolio/${p.id}" title="${loc(p, 'title')}"><img src="${p.cover_url || ''}" alt="${loc(p, 'title')}" loading="lazy" referrerpolicy="no-referrer" /></a>`)}</div>`);
    }
  }

  // unread messages for the quick list (exact count)
  const paintUnread = () => countUnreadMessages().then((c) => {
    const b = $('[data-unread]', el); if (!b) return;
    b.hidden = !c; b.textContent = c > 9 ? '9+' : String(c);
  }).catch(() => {});
  paintUnread();

  // keep «Требуют внимания» in sync when notifications change elsewhere (thread opened, mark all…)
  let timer = 0;
  const onNotifs = () => { clearTimeout(timer); timer = setTimeout(() => { paintAttention(); paintUnread(); }, 300); };
  window.addEventListener('af:notifications', onNotifs);
  return () => { clearTimeout(timer); window.removeEventListener('af:notifications', onNotifs); };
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
  <div class="ws ws--admin">
    <header class="af-page-head">
      <div><h2>${t('ws.title')}</h2><p>${t(greetingKey(new Date().getHours()), { name })} · ${t('ws.adminRole')}</p></div>
      <div class="af-row"><a class="af-btn af-btn--primary" href="admin.html">${icon('admin')}<span>${t('ws.openAdmin')}</span></a></div>
    </header>

    <section class="ws-admin-kpis" aria-label="${t('ws.adminSummary')}"><dl class="ws-kpis" data-kpis>${skelRows(1)}</dl><p class="ws-note" data-week></p></section>

    <div class="ws-grid">
      <section>
        <div class="af-section__head"><h3>${t('ws.adminRequests')}</h3><a class="af-link" href="admin.html#/projects">${t('ws.allProjects')} →</a></div>
        <div data-requests>${skelRows()}</div>
      </section>
      <section>
        <div class="af-section__head"><h3>${t('ws.adminUnanswered')}</h3><a class="af-link" href="admin.html#/messages">${t('ws.openAdminMessages')} →</a></div>
        <div data-unanswered>${skelRows(2)}</div>
      </section>
    </div>

    <section class="ws-activity">
      <div class="af-section__head"><h3>${t('ws.adminEvents')}</h3><a class="af-link" href="#/notifications">${t('ws.allEvents')} →</a></div>
      <ol class="ws-feed" data-activity><li class="af-skel af-skel-row"></li></ol>
    </section>
  </div>`);
  bindReload(el);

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
  $('[data-kpis]', el).innerHTML = stats ? String(html`${ADMIN_KPIS.map((k) => html`<div class="${['new_requests', 'unanswered'].includes(k) && stats[k] > 0 ? 'is-hot' : ''}"><dt>${t('ws.kpi.' + k)}</dt><dd class="af-num">${stats[k] ?? 0}</dd></div>`)}`) : String(errRow());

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
  else if (!reqs.length) rBox.innerHTML = String(html`<p class="ws-note">${t('ws.adminNoRequests')}</p>`);
  else {
    rBox.innerHTML = String(html`<table class="dbt">
      <thead><tr><th>${t('ws.colName')}</th><th class="dbt-hide-s">${t('ws.colClient')}</th><th>${t('ws.colStatus')}</th><th class="dbt-hide-s">${t('ws.colCreated')}</th></tr></thead>
      <tbody>${reqs.map((p) => html`<tr data-href-ext="admin.html#/projects/${p.id}">
        <td><a class="dbt-title" href="admin.html#/projects/${p.id}"><span class="dbt-ico">${icon('projects')}</span><span><b>${p.title}</b><small>${projectNo(p.number)}</small></span></a></td>
        <td class="dbt-hide-s af-muted">${who[p.client_id] || '—'}</td>
        <td><span class="af-pill af-pill--${p.status}">${t('status.' + p.status)}</span></td>
        <td class="dbt-hide-s af-muted" title="${fmtDateTime(p.created_at)}">${fmtRelative(p.created_at)}</td></tr>`)}</tbody></table>`);
    $$('tr[data-href-ext]', rBox).forEach((tr) => tr.addEventListener('click', (e) => { if (!e.target.closest('a')) location.href = tr.dataset.hrefExt; }));
  }

  const uBox = $('[data-unanswered]', el);
  if (!un) uBox.innerHTML = String(errRow());
  else uBox.innerHTML = un.length ? String(html`<div class="ov-list">${un.map((th) => html`<a href="admin.html#/messages/${th.id}">${icon('messages')}
      <span class="ov-list__main"><b>${th.subject}</b><small>${who[th.client_id] || '—'}</small></span><time class="rc-time">${fmtRelative(th.last_message_at)}</time></a>`)}</div>`)
    : String(html`<p class="ws-note">${t('ws.adminAllAnswered')}</p>`);

  // owner's own events (admin notifications, admin wording via notifText; links open AF Admin)
  const notifs = settled(rNotifs);
  $('[data-activity]', el).innerHTML = notifs?.length ? String(html`${notifs.slice(0, 8).map((n) => html`<li>
      <time>${fmtRelative(n.created_at)}</time>
      ${n.link ? html`<a href="${n.link.startsWith('admin.html') || n.link.startsWith('#/') ? n.link : '#/notifications'}">${notifText(n)}</a>` : html`<span>${notifText(n)}</span>`}</li>`)}`)
    : String(html`<li class="ws-note">${notifs ? t('ws.noActivity') : t('ws.loadError')}</li>`);
  return undefined;
}

/** «Повторить» re-runs the route through the router (proper cleanup, no duplicated listeners). */
function bindReload(el) {
  if (el.dataset.reloadBound) return;
  el.dataset.reloadBound = '1';
  el.addEventListener('click', (e) => { if (e.target.closest('[data-reload]') && el.querySelector('.ws')) navigate('/overview'); });
}
