// =====================================================================
// AF STUDIO 3.3 — Рабочее пространство (#/overview)
// A working page, not a landing: recent projects as a database table,
// items that need attention, recent activity, favourites and quick links.
// Every row comes from Supabase through the existing API (RLS applies).
// =====================================================================
import { t, loc } from '../core/i18n.js';
import { html, icon, fmtRelative, fmtDateTime, projectNo, bindRowLinks, $, $$ } from '../core/ui.js';
import { auth } from '../core/auth.js';
import { listProjects, getServices, getFavorites, getPortfolio, withMedia, projectCovers, listThreads, listNotifications, listFiles, markNotificationsRead } from '../core/api.js';
import { notifText, openNotifLink, refreshNotifications } from '../app/shell.js';
import { openSettingsCenter } from '../components/settings-center.js';

import { isActive, firstName, greetingKey, byUpdated, needsAttention, buildActivity, ATTENTION_TYPES } from '../core/workspace.js';

export { isActive, firstName, greetingKey, byUpdated, needsAttention, buildActivity, ATTENTION_TYPES };

const errRow = () => html`<p class="ws-note">${t('ws.loadError')} <button type="button" class="af-link" data-reload>${t('common.retry')}</button></p>`;

export async function render(el) {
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
    ${auth.isAdmin ? html`<p class="ws-admin">${icon('admin')}<span>${t('ws.admin')}</span><a class="af-link" href="admin.html">${t('ws.openAdmin')} →</a></p>` : ''}

    <div class="ws-grid">
      <section class="ws-projects">
        <div class="af-section__head"><h3>${t('ws.recentProjects')}</h3><a class="af-link" href="#/projects">${t('ws.allProjects')} →</a></div>
        <div data-projects><div class="af-skel af-skel-row"></div><div class="af-skel af-skel-row"></div><div class="af-skel af-skel-row"></div></div>
      </section>
      <section class="ws-attention">
        <div class="af-section__head"><h3>${t('ws.attention')}</h3><span class="af-badge" data-att-count hidden></span></div>
        <div data-attention><div class="af-skel af-skel-row"></div></div>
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

  const [rProjects, rServices, rFavs, rNotifs, rThreads, rFiles, rPortfolio] = await Promise.allSettled([
    listProjects(), getServices(), getFavorites(), listNotifications(30), listThreads(), listFiles(), getPortfolio(),
  ]);
  if (!el.isConnected) return undefined;
  const ok = (r) => r.status === 'fulfilled';
  const projects = ok(rProjects) ? byUpdated(rProjects.value) : null;
  const svc = ok(rServices) ? Object.fromEntries(rServices.value.map((s) => [s.id, s])) : {};
  const notifications = ok(rNotifs) ? rNotifs.value : null;

  // greeting line with real counters
  if (projects) {
    const active = projects.filter(isActive).length;
    const unread = notifications ? notifications.filter((n) => !n.read_at).length : 0;
    const bits = [t(greetingKey(new Date().getHours()), { name })];
    if (active) bits.push(t('ws.activeN', { n: active }));
    if (unread) bits.push(t('ws.unreadN', { n: unread }));
    $('[data-greet]', el).textContent = bits.join(' · ');
  }

  // ------------------------------------------------ recent projects (database table)
  const pBox = $('[data-projects]', el);
  if (!projects) pBox.innerHTML = String(errRow());
  else if (!projects.length) {
    pBox.innerHTML = String(html`<div class="ws-empty"><p>${t('ws.noProjects')}</p><a class="af-btn" href="#/builder">${icon('plus')}<span>${t('ws.newProject')}</span></a></div>`);
  } else {
    const list = projects.slice(0, 6);
    let covers = {};
    try { covers = await projectCovers(list); } catch (_) { /* thumbnails are optional */ }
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

  // ------------------------------------------------ needs attention
  const aBox = $('[data-attention]', el);
  if (!notifications) aBox.innerHTML = String(errRow());
  else {
    const att = needsAttention(notifications).slice(0, 5);
    const cnt = $('[data-att-count]', el); cnt.hidden = !att.length; cnt.textContent = String(att.length);
    aBox.innerHTML = att.length ? String(html`<div class="ov-list">${att.map((n) => html`
      <button type="button" class="ws-att" data-nid="${n.id}">${icon(n.type === 'message' ? 'messages' : n.type.startsWith('review') || n.type === 'comment' ? 'image' : 'projects')}
        <span class="ov-list__main"><b>${t('ws.att.' + n.type)}</b><small>${attentionSub(n)}</small></span><time>${fmtRelative(n.created_at)}</time></button>`)}</div>`)
      : String(html`<p class="ws-note">${t('ws.allClear')}</p>`);
    $$('[data-nid]', aBox).forEach((b) => b.addEventListener('click', async () => {
      const n = notifications.find((x) => x.id === b.dataset.nid);
      try { await markNotificationsRead([n.id]); refreshNotifications(); } catch (_) { /* noop */ }
      openNotifLink(n);
    }));
  }

  // ------------------------------------------------ activity
  const feed = buildActivity({ notifications: notifications || [], threads: ok(rThreads) ? rThreads.value : [], files: ok(rFiles) ? rFiles.value : [] }, 6);
  const actBox = $('[data-activity]', el);
  actBox.innerHTML = feed.length ? String(html`${feed.map((i) => html`<li>
      <time>${fmtRelative(i.at)}</time>
      ${i.kind === 'notif' ? html`<span>${notifText(i.n)}</span>` : i.kind === 'thread' ? html`<a href="#/messages/${i.th.id}">${t('ws.actThread', { subject: i.th.subject })}</a>` : html`<span>${t('ws.actFile', { name: i.f.name })}</span>`}
    </li>`)}`) : String(html`<li class="ws-note">${notifications ? t('ws.noActivity') : t('ws.loadError')}</li>`);

  // ------------------------------------------------ favourites
  const fBox = $('[data-favs]', el);
  if (!ok(rFavs) || !ok(rPortfolio)) fBox.innerHTML = String(errRow());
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

  // unread message threads for the quick list
  try {
    const { supabase } = await import('../lib/supabase.js');
    const { count } = await supabase.from('messages').select('id, threads!inner(client_id)', { count: 'exact', head: true })
      .eq('threads.client_id', auth.user.id).eq('from_admin', true).is('read_at', null);
    const b = $('[data-unread]', el); if (b && count) { b.hidden = false; b.textContent = count > 9 ? '9+' : String(count); }
  } catch (_) { /* optional */ }
  return undefined;
}

function attentionSub(n) {
  const p = n.payload || {};
  const no = p.number ? projectNo(p.number) : '';
  return [no, p.title || p.subject || p.email || ''].filter(Boolean).join(' · ') || notifText(n);
}
