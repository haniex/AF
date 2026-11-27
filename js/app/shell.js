// AF STUDIO shell: sidebar, top bar, notifications center, profile menu, mobile nav.
import { t, onLang, applyI18n } from '../core/i18n.js';
import { html, raw, $, $$, icon, initials, fmtRelative, projectNo, toast, modal, reducedMotion, esc } from '../core/ui.js';
import { auth, signOut, updateProfile } from '../core/auth.js';
import { supabase, signedUrl } from '../lib/supabase.js';
import { listNotifications, markNotificationsRead, countUnreadNotifications, countUnreadMessages, getProject } from '../core/api.js';
import { linkTarget } from '../core/workspace.js';
import { navigate, refreshRoute } from '../core/router.js';
import { applyTheme, getTheme } from '../core/theme.js';
import { getPreferences, savePreferences, onPreferencesChange } from '../core/preferences.js';
import { alertPlan, playTone, showBrowserNotification, browserPermission, bindUiSounds } from '../core/alerts.js';
import { openSettingsCenter, isSettingsOpen } from '../components/settings-center.js';
import { mountAccountMenu } from '../components/account-menu.js';
import { openShortcuts, openHelp } from '../components/help.js';
import { openPalette } from '../components/command.js';

// Sidebar collapse icon (same idea as a "panel" toggle): a frame with a left rail and a chevron
const PANEL_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/><path class="af-panel-chev" d="m15.5 9.5-2.5 2.5 2.5 2.5"/></svg>';

// 3.3 — Notion-like navigation: four calm groups, collapsible labels, settings/help/profile at the bottom.
export const NAV = [
  { id: 'workspace', group: 'nav.gWorkspace', items: [
    { path: '/overview', key: 'home', icon: 'home' },
    { path: '/notifications', key: 'inbox', icon: 'inbox', badge: 'notif' },
    { path: '/recent', key: 'recent', icon: 'clock' },
    { path: '/favorites', key: 'favorites', icon: 'heart' },
  ] },
  { id: 'studio', group: 'nav.gStudio', items: [
    { path: '/portfolio', key: 'portfolio', icon: 'portfolio' },
    { path: '/services', key: 'services', icon: 'services' },
    { path: '/lab', key: 'lab', icon: 'lab' },
  ] },
  { id: 'work', group: 'nav.gWork', items: [
    { path: '/projects', key: 'projects', icon: 'projects' },
    { path: '/files', key: 'files', icon: 'files' },
    { path: '/messages', key: 'messages', icon: 'messages', badge: 'messages' },
    { path: '/ai', key: 'ai', icon: 'ai' },
  ] },
  { id: 'tools', group: 'nav.gTools', items: [
    { path: '/builder', key: 'builder', icon: 'builder' },
    { path: '/calculator', key: 'calculator', icon: 'calc' },
    { path: '/moodboard', key: 'moodboard', icon: 'mood' },
  ] },
];
const MOBILE_TABS = ['/overview', '/projects', '/ai', '/messages'];
const NAV_CLOSED_KEY = 'af.nav.closed';
const closedGroups = () => { try { return new Set(JSON.parse(localStorage.getItem(NAV_CLOSED_KEY) || '[]')); } catch (_) { return new Set(); } };
/** nav item for a route (detail routes map to their list page) */
export function navFor(path) {
  for (const g of NAV) for (const it of g.items) if (path === it.path || path.startsWith(it.path + '/')) return { group: g, item: it };
  return null;
}

let root; let channel; let offLang; let notifs = []; let unreadMsgs = 0; let unreadNotifs = 0; let docClick; let offPrefs; let menuCleanup = null;

export function mountShell(el) {
  root = el;
  document.body.classList.add('af-app-on');
  render();
  offLang = onLang(() => { render(); highlight(); refreshRoute(); });
  subscribeRealtime();
  loadNotifications();
  maybeOnboard();
  docClick = (e) => {
    if (!e.target.closest('.af-pop, [data-pop]')) closePops();
  };
  document.addEventListener('click', docClick);
  document.addEventListener('keydown', onKey);
  offPrefs = onPreferencesChange(() => paintSideToggle());
  window.addEventListener('af:onboarding', onTour);
  window.addEventListener('af:crumb', onCrumb);
  bindUiSounds();
  return $('#af-view', root);
}

export function unmountShell() {
  offLang?.(); offLang = null;
  offPrefs?.(); offPrefs = null;
  menuCleanup?.(); menuCleanup = null;
  window.removeEventListener('af:onboarding', onTour);
  window.removeEventListener('af:crumb', onCrumb);
  if (channel) { supabase.removeChannel(channel); channel = null; }
  document.removeEventListener('click', docClick);
  document.removeEventListener('keydown', onKey);
  if (root) root.innerHTML = '';
  document.body.classList.remove('af-app-on', 'af-nav-open');
  notifs = [];
}

// ---------------------------------------------------------------------
// Keyboard: Esc, Ctrl/⌘+, (settings), [ (compact sidebar), ? (shortcuts), G→O/P/A/F/M
// ---------------------------------------------------------------------
let gAt = 0;
const GO = { o: '/overview', p: '/projects', a: '/ai', f: '/files', m: '/messages' };
const onKey = (e) => {
  if (e.key === 'Escape') { closePops(); document.body.classList.remove('af-nav-open'); return; }
  if ((e.ctrlKey || e.metaKey) && e.key === ',') { e.preventDefault(); closePops(); openSettingsCenter(); return; }
  if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K' || e.key === 'л' || e.key === 'Л')) { e.preventDefault(); closePops(); if (!document.querySelector('.af-modal')) search(); return; }
  const typing = e.target.closest?.('input, textarea, select, [contenteditable="true"], [contenteditable=""]');
  if (typing || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.af-modal')) return;
  const key = e.key.toLowerCase();
  if (e.key === '[') { e.preventDefault(); toggleSidebar(); return; }
  if (e.key === '?') { e.preventDefault(); openShortcuts(); return; }
  if (key === 'g' || key === 'п') { gAt = Date.now(); return; }
  if (gAt && Date.now() - gAt < 1200) {
    const map = { щ: 'o', з: 'p', ф: 'a', а: 'f', ь: 'm' };
    const to = GO[key] || GO[map[key]];
    gAt = 0; if (to) { e.preventDefault(); navigate(to); }
  }
};
const onTour = () => maybeOnboard(true);

// ---------------------------------------------------------------------
// Compact sidebar (account preference appearance.sidebar)
// ---------------------------------------------------------------------
const isCompact = () => getPreferences().appearance.sidebar === 'compact';
const desktop = () => window.matchMedia('(min-width: 861px)').matches;
async function toggleSidebar() {
  if (!desktop()) { document.body.classList.toggle('af-nav-open'); return; }
  const next = isCompact() ? 'expanded' : 'compact';
  try { await savePreferences('appearance', { sidebar: next }); }
  catch (err) {
    // still let the user collapse the menu on this page view if the server is unreachable
    document.documentElement.setAttribute('data-af-sidebar', next);
    toast(t(err.code === 'not_installed' ? 'sc.err.notInstalled' : 'sc.err.sidebar'), 'err', 5000);
  }
  paintSideToggle();
}
function paintSideToggle() {
  const compact = document.documentElement.getAttribute('data-af-sidebar') === 'compact';
  $$('[data-side-toggle]', root).forEach((b) => {
    b.setAttribute('aria-expanded', String(!compact));
    b.setAttribute('aria-label', t(compact ? 'nav.expand' : 'nav.collapse'));
    b.dataset.tip = t(compact ? 'nav.expand' : 'nav.collapse');
  });
}

function navItem(it) {
  return html`<a class="af-nav__item" href="#${it.path}" data-path="${it.path}" data-tip="${t('nav.' + it.key)}">
    ${icon(it.icon)}<span>${t('nav.' + it.key)}</span>${it.badge ? html`<em class="af-badge" data-badge="${it.badge}" hidden></em>` : ''}</a>`;
}

function render() {
  const p = auth.profile || {};
  const name = p.full_name || auth.user?.email || '';
  const keepView = $('#af-view', root);
  const closed = closedGroups();
  root.innerHTML = String(html`
  <div class="af-shell">
    <aside class="af-side" aria-label="${t('nav.menu')}">
      <div class="af-side__head">
        <a class="af-side__brand" href="#/overview" aria-label="AF STUDIO"><span class="af-mark">AF</span><span class="af-side__studio">STUDIO</span></a>
        <button type="button" class="af-icon-btn af-side__toggle" data-side-toggle aria-controls="af-side-nav">${raw(PANEL_ICON)}</button>
      </div>
      <button type="button" class="af-side__search" data-search>${icon('search')}<span>${t('cp.short')}</span><kbd class="am-kbd">Ctrl K</kbd></button>
      <nav class="af-nav" id="af-side-nav">
        ${NAV.map((g) => html`<div class="af-nav__group ${closed.has(g.id) ? 'is-collapsed' : ''}" data-group="${g.id}">
          <button type="button" class="af-nav__label" data-group-toggle="${g.id}" aria-expanded="${!closed.has(g.id)}">${icon('chevron')}<span>${t(g.group)}</span></button>
          <div class="af-nav__items">${g.items.map(navItem)}</div></div>`)}
      </nav>
      <div class="af-side__foot">
        <button type="button" class="af-nav__item" data-open-settings data-tip="${t('nav.settings')}">${icon('settings')}<span>${t('nav.settings')}</span></button>
        <button type="button" class="af-nav__item" data-open-help data-tip="${t('help.title')}">${icon('help')}<span>${t('help.title')}</span></button>
        ${auth.isAdmin ? html`<a class="af-nav__item" href="admin.html" data-tip="${t('nav.admin')}">${icon('admin')}<span>${t('nav.admin')}</span></a>` : ''}
        <div class="af-pop-wrap">
          <button type="button" class="af-side__user" data-pop="account" aria-haspopup="menu" data-tip="${name}">
            <span class="af-avatar" data-avatar>${initials(name)}</span>
            <span class="af-side__who"><b>${name}</b><small>${auth.user?.email || ''}</small></span>
          </button>
          <div class="af-pop af-pop--account af-pop--side" data-pop-panel="account" hidden></div>
        </div>
      </div>
    </aside>
    <div class="af-scrim" data-close-nav></div>

    <div class="af-main">
      <header class="af-top">
        <button type="button" class="af-icon-btn af-top__menu" data-side-toggle aria-label="${t('nav.menu')}">${raw(PANEL_ICON)}</button>
        <nav class="af-crumbs" aria-label="${t('nav.crumbs')}">
          <span class="af-crumbs__group" data-crumb-group></span>
          <a class="af-crumbs__page" data-crumb-page href="#/overview"><h1 id="af-title">${t('nav.home')}</h1></a>
          <span class="af-crumbs__extra" data-crumb-extra hidden></span>
        </nav>
        <div class="af-top__actions">
          <button type="button" class="af-top__search" data-search aria-label="${t('cp.title')}">${icon('search')}<span>${t('cp.placeholder')}</span><kbd class="am-kbd">Ctrl K</kbd></button>
          <div class="af-pop-wrap">
            <button type="button" class="af-icon-btn af-bell" data-pop="notif" aria-label="${t('notif.title')}" aria-haspopup="true">
              ${icon('bell')}<em class="af-dot-count" hidden></em></button>
            <div class="af-pop af-pop--notif" data-pop-panel="notif" hidden>
              <header><b>${t('notif.title')}</b><button type="button" class="af-link" data-mark-all>${t('notif.markAll')}</button></header>
              <div class="af-notif-list"></div>
              <a class="af-pop__foot" href="#/notifications">${t('common.viewAll')}</a>
            </div>
          </div>
          <button type="button" class="af-icon-btn" data-theme aria-label="${t('nav.theme')}">${icon(getTheme() === 'dark' ? 'sun' : 'moon')}</button>
          <div class="af-pop-wrap af-top__me">
            <button type="button" class="af-top__avatar" data-pop="profile" aria-label="${t('nav.profile')}"><span class="af-avatar" data-avatar>${initials(name)}</span></button>
            <div class="af-pop af-pop--account af-pop--top" data-pop-panel="profile" hidden></div>
          </div>
        </div>
      </header>
      <main id="af-view" class="af-view" tabindex="-1"></main>
    </div>

    <nav class="af-tabbar" aria-label="${t('nav.menu')}">
      ${NAV.flatMap((g) => g.items).filter((i) => MOBILE_TABS.includes(i.path)).map((it) => html`
        <a href="#${it.path}" data-path="${it.path}">${icon(it.icon)}<span>${t('nav.' + it.key)}</span>${it.badge === 'messages' ? html`<em class="af-badge af-badge--dot" data-badge="messages" hidden></em>` : ''}</a>`)}
      <button type="button" data-open-nav>${icon('more')}<span>${t('common.more')}</span></button>
    </nav>
  </div>`);

  $('[data-theme]', root).addEventListener('click', async (e) => {
    const next = getTheme() === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    e.currentTarget.innerHTML = String(icon(next === 'dark' ? 'sun' : 'moon'));
    try { await updateProfile({ theme: next }); } catch (_) { /* non-critical */ }
  });
  $$('[data-pop]', root).forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); togglePop(b.dataset.pop, b); }));
  $('[data-mark-all]', root).addEventListener('click', async () => {
    const { error } = await markNotificationsRead();
    if (error) { toast(t('errors.generic'), 'err'); return; }
    notifs.forEach((n) => (n.read_at = n.read_at || new Date().toISOString())); unreadNotifs = 0;
    paintNotifs(); paintBadges(); emitNotifs();
  });
  $$('[data-open-nav]', root).forEach((b) => b.addEventListener('click', () => document.body.classList.add('af-nav-open')));
  $$('[data-side-toggle]', root).forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); toggleSidebar(); }));
  $$('[data-search]', root).forEach((b) => b.addEventListener('click', () => { document.body.classList.remove('af-nav-open'); closePops(); search(); }));
  $$('[data-group-toggle]', root).forEach((b) => b.addEventListener('click', () => {
    const g = b.closest('[data-group]'); const shut = !g.classList.contains('is-collapsed');
    g.classList.toggle('is-collapsed', shut); b.setAttribute('aria-expanded', String(!shut));
    const set = closedGroups(); if (shut) set.add(g.dataset.group); else set.delete(g.dataset.group);
    try { localStorage.setItem(NAV_CLOSED_KEY, JSON.stringify([...set])); } catch (_) { /* noop */ }
  }));
  // Settings open as a central window over the current screen (route is not changed)
  $$('[data-open-settings]', root).forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault(); document.body.classList.remove('af-nav-open'); closePops(); openSettingsCenter();
  }));
  $$('[data-open-help]', root).forEach((a) => a.addEventListener('click', () => { document.body.classList.remove('af-nav-open'); closePops(); openHelp(); }));
  paintSideToggle();
  $('[data-close-nav]', root).addEventListener('click', () => document.body.classList.remove('af-nav-open'));
  $$('.af-nav a, .af-tabbar a, .af-side__foot a', root).forEach((a) => a.addEventListener('click', () => document.body.classList.remove('af-nav-open')));
  if (keepView) $('#af-view', root).replaceWith(keepView);
  paintNotifs(); paintAvatar(); paintBadges(); paintCrumbs();
}

const search = () => openPalette(NAV.flatMap((g) => g.items), { onSettings: () => openSettingsCenter() });

// ---------------------------------------------------------------------
// Breadcrumbs: group / page (/ detail title — sent by detail views via the 'af:crumb' event)
// ---------------------------------------------------------------------
let crumbPath = '/overview'; let crumbTitle = 'nav.home'; let crumbExtra = '';
function paintCrumbs() {
  if (!root) return;
  const nav = navFor(crumbPath);
  const g = $('[data-crumb-group]', root); const pg = $('[data-crumb-page]', root); const ex = $('[data-crumb-extra]', root);
  if (!g || !pg) return;
  g.textContent = nav ? t(nav.group.group) : '';
  g.hidden = !nav;
  pg.href = '#' + (nav ? nav.item.path : crumbPath);
  $('#af-title', root).textContent = t(crumbTitle);
  ex.textContent = crumbExtra; ex.hidden = !crumbExtra;
  pg.classList.toggle('is-link', !!crumbExtra);
}
const onCrumb = (e) => { crumbExtra = String(e.detail?.label || '').slice(0, 120); paintCrumbs(); };

function paintIdentity() {
  const p = auth.profile || {};
  const name = p.full_name || auth.user?.email || '';
  $$('.af-side__who b, .af-pop__me b', root).forEach((b) => (b.textContent = name));
  $$('.af-side__user', root).forEach((b) => { b.dataset.tip = name; });
  $$('[data-avatar]', root).forEach((a) => (a.textContent = initials(name)));
  paintAvatar();
}

function togglePop(name, anchor) {
  const panel = $(`[data-pop-panel="${name}"]`, root);
  const open = panel.hidden;
  closePops();
  if (!open) return;
  if (name === 'account' || name === 'profile') {
    menuCleanup?.();
    menuCleanup = mountAccountMenu(panel, { close: closePops });
  }
  panel.hidden = false; anchor?.setAttribute('aria-expanded', 'true');
  requestAnimationFrame(() => panel.classList.add('is-open'));
  if (name === 'notif') loadNotifications();
  if (name === 'account' || name === 'profile') setTimeout(() => $('[role=menuitem]', panel)?.focus({ preventScroll: true }), 60);
}
function closePops() {
  $$('.af-pop', root || document).forEach((p) => { p.classList.remove('is-open'); p.hidden = true; });
  $$('[data-pop][aria-expanded="true"]', root || document).forEach((b) => b.setAttribute('aria-expanded', 'false'));
  menuCleanup?.(); menuCleanup = null;
}

/** Called by the router on every navigation */
export function setActive(path, titleKey) {
  crumbPath = path; crumbTitle = titleKey; crumbExtra = ''; paintCrumbs();
  if (path !== '/settings') sessionStorage.setItem('af.lastRoute', location.hash || '#/overview');
  if (path !== '/settings' && !path.startsWith('/ai')) sessionStorage.setItem('af.prevRoute', location.hash || '#/overview');
  document.title = `${t(titleKey)} — AF STUDIO`;
  highlight(path);
  closePops();
}
let lastPath = '/overview';
function highlight(path = lastPath) {
  lastPath = path;
  $$('[data-path]', root).forEach((a) => {
    const on = path === a.dataset.path || path.startsWith(a.dataset.path + '/');
    a.classList.toggle('is-active', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
}

// ---------------------------------------------------------------------
// Avatar
// ---------------------------------------------------------------------
export async function paintAvatar() {
  const p = auth.profile;
  if (!p?.avatar_path) return;
  const url = await signedUrl('avatars', p.avatar_path);
  if (!url) return;
  $$('[data-avatar]', root).forEach((a) => { a.innerHTML = ''; const img = new Image(); img.alt = ''; img.src = url; a.appendChild(img); });
}
auth.on('profile', () => { if (root?.isConnected && root.firstElementChild) paintIdentity(); });

// ---------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------
export function notifText(n) {
  const p = n.payload || {};
  const no = p.number ? projectNo(p.number) : '';
  const map = {
    project_created: () => t('notif.project_created', { no }),
    project_status: () => t('notif.project_status', { no, status: t('status.' + p.to) }),
    project_done: () => t('notif.project_done', { no }),
    message: () => t('notif.message', { subject: p.subject || '' }),
    comment: () => t('notif.comment', { title: p.title || '' }),
    review_request: () => t('notif.review_request', { title: p.title || '', version: p.version || 1 }),
    review_decision: () => t('notif.review_decision', { title: p.title || '' }),
    new_user: () => t('notif.new_user', { email: p.email || '' }),
  };
  return (map[n.type] || (() => t('notif.generic')))();
}
/**
 * Open the target of a notification. Phase 1A: links to a project / thread that no longer exists
 * show a clear message (and the notification is marked read) instead of an empty «not found» page.
 */
export async function openNotifLink(n) {
  if (!n?.link) return;
  if (n.link.startsWith('admin.html')) { location.href = n.link; return; }
  if (!n.link.startsWith('#/')) return;
  const tgt = linkTarget(n.link);
  if (tgt) {
    let exists = true;
    try {
      if (tgt.kind === 'project') exists = !!(await getProject(tgt.id));
      else { const { data, error } = await supabase.from('threads').select('id').eq('id', tgt.id).maybeSingle(); exists = !!data || !!error; }
    } catch (_) { exists = true; /* network error: let the page itself report it */ }
    if (!exists) {
      toast(t(tgt.kind === 'project' ? 'notif.goneProject' : 'notif.goneThread'), 'info');
      if (!n.read_at) { await markNotificationsRead([n.id]); refreshNotifications(); }
      return;
    }
  }
  navigate(n.link.slice(1));
}

/** Tell open pages (e.g. the workspace) that notification state changed. */
const emitNotifs = () => window.dispatchEvent(new CustomEvent('af:notifications', { detail: { unread: unreadNotifs } }));

async function loadNotifications() {
  // list = last 30 for the popover; counters = exact server counts (not limited to the list)
  const [l, cn, cm] = await Promise.allSettled([listNotifications(30), countUnreadNotifications(), countUnreadMessages()]);
  if (l.status === 'fulfilled') notifs = l.value; else console.warn('notifications', l.reason);
  if (cn.status === 'fulfilled') unreadNotifs = cn.value; else unreadNotifs = notifs.filter((n) => !n.read_at).length;
  if (cm.status === 'fulfilled') unreadMsgs = cm.value; else console.warn('unread messages', cm.reason);
  paintNotifs(); paintBadges(); emitNotifs();
}

function paintNotifs() {
  const list = $('.af-notif-list', root);
  if (!list) return;
  const dot = $('.af-dot-count', root);
  dot.hidden = !unreadNotifs; dot.textContent = unreadNotifs > 9 ? '9+' : String(unreadNotifs);
  list.innerHTML = notifs.length ? String(html`${notifs.slice(0, 8).map((n) => html`
    <button type="button" class="af-notif ${n.read_at ? '' : 'is-unread'}" data-nid="${n.id}">
      <span class="af-notif__dot"></span>
      <span class="af-notif__body"><b>${notifText(n)}</b>${n.payload?.preview ? html`<small>${n.payload.preview}</small>` : ''}<time>${fmtRelative(n.created_at)}</time></span>
    </button>`)}`) : String(html`<p class="af-notif-empty">${t('notif.empty')}</p>`);
  $$('[data-nid]', list).forEach((b) => b.addEventListener('click', async () => {
    const n = notifs.find((x) => x.id === b.dataset.nid);
    if (!n.read_at) { n.read_at = new Date().toISOString(); unreadNotifs = Math.max(0, unreadNotifs - 1); markNotificationsRead([n.id]); paintNotifs(); paintBadges(); emitNotifs(); }
    closePops(); openNotifLink(n);
  }));
}
export const getNotifs = () => notifs;

function paintBadges() {
  if (!root) return;
  $$('[data-badge="messages"]', root).forEach((b) => { b.hidden = !unreadMsgs; if (!b.classList.contains('af-badge--dot')) b.textContent = unreadMsgs > 9 ? '9+' : String(unreadMsgs); });
  $$('[data-badge="notif"]', root).forEach((b) => { b.hidden = !unreadNotifs; b.textContent = unreadNotifs > 9 ? '9+' : String(unreadNotifs); });
}
export function bumpUnreadMessages(delta) { unreadMsgs = Math.max(0, unreadMsgs + delta); paintBadges(); }
export const refreshNotifications = () => loadNotifications();

function subscribeRealtime() {
  channel = supabase.channel('af-user-' + auth.user.id)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${auth.user.id}` }, (payload) => {
      const n = payload.new;
      notifs.unshift(n); notifs = notifs.slice(0, 30);
      if (!n.read_at) unreadNotifs++;
      if (n.type === 'message') unreadMsgs++;
      paintNotifs(); paintBadges(); emitNotifs();
      // 3.0: per-category pop-ups, sound, system notification and quiet hours (record always stays in the center)
      const plan = alertPlan(n, getPreferences(), { hidden: document.visibilityState !== 'visible', permission: browserPermission() });
      if (plan.toast) toast(notifText(n), 'info');
      if (plan.sound) playTone('notify');
      if (plan.browser) showBrowserNotification('AF STUDIO', notifText(n), n.link);
      const bell = $('.af-bell', root);
      if (bell && plan.toast && !reducedMotion()) { bell.classList.remove('is-ring'); void bell.offsetWidth; bell.classList.add('is-ring'); }
      window.dispatchEvent(new CustomEvent('af:notification', { detail: n }));
    })
    .subscribe();
}

// ---------------------------------------------------------------------
// Onboarding (first visit)
// ---------------------------------------------------------------------
async function maybeOnboard(force = false) {
  if (!auth.profile || (auth.profile.onboarded && !force)) return;
  if (isSettingsOpen()) return;
  const steps = [1, 2, 3];
  let i = 0;
  const body = document.createElement('div');
  const paint = () => {
    body.innerHTML = String(html`<div class="af-onb">
      <div class="af-onb__art af-onb__art--${i + 1}" aria-hidden="true"><span></span><span></span><span></span></div>
      <h3>${t(`overview.onbTitle${i + 1}`)}</h3><p>${t(`overview.onbText${i + 1}`)}</p>
      <div class="af-onb__dots">${steps.map((s, k) => html`<i class="${k === i ? 'is-on' : ''}"></i>`)}</div></div>`);
  };
  paint();
  await modal({
    title: 'AF STUDIO', size: 'sm', body,
    actions: [{
      label: t('common.next'), primary: true,
      onClick: (_, close) => { if (i < steps.length - 1) { i++; paint(); const b = $('.af-modal [data-act="0"]'); if (i === steps.length - 1 && b) b.textContent = t('overview.onbDone'); return false; } close(true); return false; },
    }],
  });
  try { await updateProfile({ onboarded: true }); } catch (_) { /* noop */ }
}
export { esc, applyI18n };
