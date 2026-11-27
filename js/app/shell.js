// =====================================================================
// AF STUDIO 2A — application shell: sidebar, top bar, menus, notifications, mobile navigation.
// Structure:  sidebar (brand · workspace switcher · main navigation · Inbox · pinned projects ·
//             spaces · settings / theme / help · profile)  +  top bar (breadcrumbs · search ·
//             «Создать» · notifications · profile)  +  bottom tab bar on phones.
// Every control is functional; data comes from the existing RLS-protected queries.
// =====================================================================
import { t, onLang, applyI18n } from '../core/i18n.js';
import { html, $, $$, icon, initials, fmtRelative, projectNo, toast, modal, reducedMotion, esc } from '../core/ui.js';
import { auth, updateProfile } from '../core/auth.js';
import { supabase, signedUrl } from '../lib/supabase.js';
import { listNotifications, markNotificationsRead, countUnreadNotifications, countUnreadMessages, getProject, listProjects, uploadFile } from '../core/api.js';
import { linkTarget } from '../core/workspace.js';
import { navigate, refreshRoute, currentPath } from '../core/router.js';
import { applyTheme, getTheme } from '../core/theme.js';
import { getPreferences, savePreferences, onPreferencesChange } from '../core/preferences.js';
import { alertPlan, playTone, showBrowserNotification, browserPermission, bindUiSounds } from '../core/alerts.js';
import { openSettingsCenter, isSettingsOpen } from '../components/settings-center.js';
import { mountAccountMenu } from '../components/account-menu.js';
import { openShortcuts, openHelp } from '../components/help.js';
import { openPalette } from '../components/command.js';
import { wxIcon } from '../core/wx-icons.js';
import { recordVisit } from '../core/local-store.js';
import * as WS from '../core/ws-api.js';
import { projectDialog, taskDialog, uploadMany, typeIcon, projectBadge, hrefOf, titleOf } from '../components/ws-ui.js';
import { setAiLaunch } from '../core/launch.js';

// 2A navigation. `side: false` groups are not listed in the sidebar (they live inside «Студия»),
// but stay searchable (Ctrl K) and keep their breadcrumbs.
export const NAV = [
  { id: 'main', group: 'nav.gWorkspace', side: true, items: [
    { path: '/overview', key: 'overview', icon: 'home' },
    { path: '/projects', key: 'projectsNav', icon: 'projects' },
    { path: '/documents', key: 'documents', icon: 'wx:doc' },
    { path: '/files', key: 'files', icon: 'files' },
    { path: '/tasks', key: 'tasks', icon: 'wx:tasks' },
    { path: '/ai', key: 'assistant', icon: 'ai' },
    { path: '/studio', key: 'studio', icon: 'wx:studio' },
    { path: '/lab', key: 'lab', icon: 'lab' },
  ] },
  { id: 'inbox', group: 'nav.gInbox', side: true, items: [
    { path: '/notifications', key: 'inbox', icon: 'inbox', badge: 'notif' },
    { path: '/messages', key: 'messages', icon: 'messages', badge: 'messages' },
  ] },
  // Phase 3: everything the user keeps across projects
  { id: 'lib', group: 'nav.gLibrary', side: true, items: [
    { path: '/recent', key: 'recent', icon: 'clock' },
    { path: '/favorites', key: 'favorites', icon: 'wx:star' },
    { path: '/trash', key: 'trash', icon: 'trash' },
  ] },
  { id: 'studio', group: 'nav.studio', side: false, parent: '/studio', items: [
    { path: '/orders', key: 'orders', icon: 'portfolio' },
    { path: '/orders/files', key: 'orderFiles', icon: 'files' },
    { path: '/portfolio', key: 'portfolio', icon: 'portfolio' },
    { path: '/services', key: 'services', icon: 'services' },
    { path: '/builder', key: 'builder', icon: 'builder' },
    { path: '/calculator', key: 'calculator', icon: 'calc' },
    { path: '/moodboard', key: 'moodboard', icon: 'mood' },
  ] },
];
const MOBILE_TABS = ['/overview', '/projects', '/ai', '/tasks'];
const SEC_CLOSED_KEY = 'af.wx.closed';
const closedSecs = () => { try { return new Set(JSON.parse(localStorage.getItem(SEC_CLOSED_KEY) || '[]')); } catch (_) { return new Set(); } };

/** nav item for a route (detail routes map to their list page) */
export function navFor(path) {
  let best = null;
  for (const g of NAV) for (const it of g.items) {
    if ((path === it.path || path.startsWith(it.path + '/')) && (!best || it.path.length > best.item.path.length)) best = { group: g, item: it };
  }
  return best;
}
/** sidebar entry that is highlighted for a route (Studio tools highlight «Студия») */
const sidePathFor = (path) => { const n = navFor(path); return n ? (n.group.side ? n.item.path : n.group.parent) : path; };
const ico = (name) => (String(name).startsWith('wx:') ? wxIcon(name.slice(3)) : icon(name));
const label = (it) => t('nav.' + it.key);

let root; let channel; let offLang; let notifs = []; let unreadMsgs = 0; let unreadNotifs = 0; let docClick; let offPrefs; let menuCleanup = null;

export function mountShell(el) {
  root = el;
  document.body.classList.add('af-app-on');
  render();
  offLang = onLang(() => { render(); highlight(); refreshRoute(); });
  subscribeRealtime();
  loadNotifications();
  loadPinned();
  maybeOnboard();
  docClick = (e) => {
    if (!e.target.closest('.af-pop, [data-pop]')) closePops();
    // a link in the drawer / tab bar / a menu was followed → close the drawer and menus
    if (root?.contains(e.target) && e.target.closest('.wx-side a[href], .wx-tabbar a[href], .wx-pop a[href]')) { document.body.classList.remove('af-nav-open'); closePops(); }
  };
  document.addEventListener('click', docClick);
  document.addEventListener('keydown', onKey);
  offPrefs = onPreferencesChange(() => paintSideToggle());
  window.addEventListener('af:onboarding', onTour);
  window.addEventListener('af:crumb', onCrumb);
  window.addEventListener('ws:favorites', onPins);
  window.addEventListener('af:theme', paintThemeItem);
  bindUiSounds();
  return $('#af-view', root);
}

export function unmountShell() {
  offLang?.(); offLang = null;
  offPrefs?.(); offPrefs = null;
  menuCleanup?.(); menuCleanup = null;
  window.removeEventListener('af:onboarding', onTour);
  window.removeEventListener('af:crumb', onCrumb);
  window.removeEventListener('ws:favorites', onPins);
  window.removeEventListener('af:theme', paintThemeItem);
  if (channel) { supabase.removeChannel(channel); channel = null; }
  document.removeEventListener('click', docClick);
  document.removeEventListener('keydown', onKey);
  if (root) root.innerHTML = '';
  document.body.classList.remove('af-app-on', 'af-nav-open');
  notifs = []; favItems = null;
}

// ---------------------------------------------------------------------
// Keyboard: Esc, Ctrl/⌘+K (search), Ctrl/⌘+, (settings), [ (sidebar), ? (shortcuts), G→O/P/A/F/M/T/D
// ---------------------------------------------------------------------
let gAt = 0;
const GO = { o: '/overview', p: '/projects', a: '/ai', f: '/files', m: '/messages', t: '/tasks', d: '/documents' };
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
    const map = { щ: 'o', з: 'p', ф: 'a', а: 'f', ь: 'm', е: 't', в: 'd' };
    const to = GO[key] || GO[map[key]];
    gAt = 0; if (to) { e.preventDefault(); navigate(to); }
  }
};
const onTour = () => maybeOnboard(true);

// ---------------------------------------------------------------------
// Sidebar: desktop — full / compact rail (account preference appearance.sidebar);
// tablet — rail that expands over the page; phone — drawer.
// ---------------------------------------------------------------------
const isCompact = () => getPreferences().appearance.sidebar === 'compact';
const wide = () => window.matchMedia('(min-width: 1101px)').matches;
async function toggleSidebar() {
  if (!wide()) { document.body.classList.toggle('af-nav-open'); return; }
  const next = isCompact() ? 'expanded' : 'compact';
  document.documentElement.setAttribute('data-af-sidebar', next); // instant; the account preference follows
  paintSideToggle();
  try { await savePreferences('appearance', { sidebar: next }); }
  catch (err) {
    // the account preference could not be saved (rolled back): keep the user's choice for this page view
    document.documentElement.setAttribute('data-af-sidebar', next);
    toast(t(err.code === 'not_installed' ? 'sc.err.notInstalled' : 'sc.err.sidebar'), 'err', 5000);
  }
  paintSideToggle();
}
function paintSideToggle() {
  if (!root) return;
  const compact = document.documentElement.getAttribute('data-af-sidebar') === 'compact';
  $$('[data-side-toggle]', root).forEach((b) => {
    b.setAttribute('aria-expanded', String(!compact));
    b.setAttribute('aria-label', t(compact ? 'nav.expand' : 'nav.collapse'));
    b.dataset.tip = t(compact ? 'nav.expand' : 'nav.collapse');
  });
}

function navItem(it) {
  return html`<a class="wx-nav__item" href="#${it.path}" data-path="${it.path}" data-tip="${label(it)}">
    ${ico(it.icon)}<span>${label(it)}</span>${it.badge ? html`<em class="wx-count" data-badge="${it.badge}" hidden></em>` : ''}</a>`;
}
function section(id, title, body, extra = '') {
  const closed = closedSecs().has(id);
  return html`<div class="wx-sec ${closed ? 'is-closed' : ''}" data-sec="${id}">
    <div class="wx-sec__head"><button type="button" class="wx-sec__toggle" data-sec-toggle="${id}" aria-expanded="${!closed}">${icon('chevron')}<span>${title}</span></button>${extra}</div>
    <div class="wx-sec__body">${body}</div></div>`;
}
const spaceName = () => t('wx.space.personal');
const roleName = () => t(auth.isAdmin ? 'sc.roleAdmin' : 'sc.roleClient');

function createMenu() {
  const it = (id, ic, key) => html`<button type="button" role="menuitem" data-create="${id}">${ico(ic)}<span><b>${t('wx.create.' + key)}</b><small>${t('wx.create.' + key + 'Hint')}</small></span></button>`;
  return html`<div class="wx-menu" role="menu" aria-label="${t('wx.create.title')}">
    <p class="wx-menu__label">${t('wx.create.title')}</p>
    ${it('project', 'projects', 'project')}
    ${it('document', 'wx:doc', 'document')}
    ${it('task', 'wx:tasks', 'task')}
    ${it('upload', 'upload', 'upload')}
    <div class="wx-menu__sep"></div>
    <p class="wx-menu__label">AF AI</p>
    ${it('chat', 'wx:chat', 'chat')}
    ${it('aidoc', 'spark', 'aidoc')}
    ${it('site', 'wx:site', 'site')}
    ${it('slides', 'wx:slides', 'slides')}
    <div class="wx-menu__sep"></div>
    ${it('request', 'builder', 'request')}
    ${it('moodboard', 'mood', 'moodboard')}
  </div>`;
}
function spaceMenu() {
  return html`<div class="wx-menu" role="menu" aria-label="${t('wx.space.title')}">
    <p class="wx-menu__label">${t('wx.space.title')}</p>
    <a role="menuitem" href="#/overview" class="is-current" >${wxIcon('space')}<span><b>${spaceName()}</b><small>${auth.user?.email || ''}</small></span>${icon('check')}</a>
    ${auth.isAdmin ? html`<a role="menuitem" href="admin.html">${icon('admin')}<span><b>AF Admin</b><small>${t('wx.space.adminHint')}</small></span>${wxIcon('ext')}</a>` : ''}
    <div class="wx-menu__sep"></div>
    <button type="button" role="menuitem" data-ws-settings>${icon('settings')}<span><b>${t('wx.space.settings')}</b></span></button>
  </div>`;
}

function render() {
  const p = auth.profile || {};
  const name = p.full_name || auth.user?.email || '';
  const keepView = $('#af-view', root);
  const sideGroups = NAV.filter((g) => g.side);
  const [mainG, inboxG, libG] = sideGroups;
  root.innerHTML = String(html`
  <div class="wx" data-shell>
    <aside class="wx-side" id="wx-side" aria-label="${t('nav.menu')}">
      <div class="wx-side__top">
        <a class="wx-brand" href="#/overview" aria-label="AF STUDIO" data-tip="AF STUDIO"><span class="wx-logo">AF</span><span class="wx-brand__name">AF STUDIO</span></a>
        <button type="button" class="wx-icon wx-side__toggle" data-side-toggle aria-controls="wx-side">${wxIcon('panel')}</button>
      </div>
      <div class="af-pop-wrap wx-ws-wrap">
        <button type="button" class="wx-ws" data-pop="ws" aria-haspopup="menu" aria-expanded="false" data-tip="${spaceName()}">
          <span class="wx-ws__av" data-ws-av>${initials(name)}</span>
          <span class="wx-ws__txt"><b>${spaceName()}</b><small>${roleName()}</small></span>${wxIcon('updown')}
        </button>
        <div class="af-pop wx-pop wx-pop--ws" data-pop-panel="ws" hidden>${spaceMenu()}</div>
      </div>
      <nav class="wx-nav" aria-label="${t('nav.menu')}">
        <div class="wx-nav__list">${mainG.items.map(navItem)}</div>
        ${section('inbox', t(inboxG.group), html`<div class="wx-nav__list">${inboxG.items.map(navItem)}</div>`)}
        ${section('lib', t(libG.group), html`<div class="wx-nav__list">${libG.items.map(navItem)}</div>`)}
        ${section('pins', t('w3.side.favorites'), html`<div class="wx-nav__list" data-pins><p class="wx-side__hint">${t('common.loading')}</p></div>`)}
        ${section('spaces', t('wx.side.spaces'), html`<div class="wx-nav__list">
          <a class="wx-nav__item wx-nav__item--space is-current" href="#/overview" data-tip="${spaceName()}"><span class="wx-mini-av">${initials(name)}</span><span>${spaceName()}</span></a>
          ${auth.isAdmin ? html`<a class="wx-nav__item wx-nav__item--space" href="admin.html" data-tip="AF Admin"><span class="wx-mini-av">A</span><span>AF Admin</span>${wxIcon('ext')}</a>` : ''}</div>`)}
      </nav>
      <div class="wx-side__foot">
        <button type="button" class="wx-nav__item" data-open-settings data-tip="${t('nav.settings')}">${icon('settings')}<span>${t('nav.settings')}</span><kbd class="wx-kbd">Ctrl ,</kbd></button>
        <button type="button" class="wx-nav__item" data-theme data-tip="${t('nav.theme')}"></button>
        <button type="button" class="wx-nav__item" data-open-help data-tip="${t('help.title')}">${icon('help')}<span>${t('help.title')}</span></button>
        <div class="af-pop-wrap">
          <button type="button" class="wx-me af-side__user" data-pop="account" aria-haspopup="menu" data-tip="${name}">
            <span class="af-avatar" data-avatar>${initials(name)}</span>
            <span class="wx-me__who"><b>${name}</b><small>${auth.user?.email || ''}</small></span>${icon('more')}
          </button>
          <div class="af-pop af-pop--account af-pop--side wx-pop wx-pop--side" data-pop-panel="account" hidden></div>
        </div>
      </div>
    </aside>
    <div class="wx-scrim" data-close-nav></div>

    <div class="wx-main">
      <header class="wx-top">
        <button type="button" class="wx-icon wx-top__menu" data-open-nav aria-label="${t('nav.menu')}" aria-controls="wx-side">${icon('menu')}</button>
        <nav class="wx-crumbs" aria-label="${t('nav.crumbs')}">
          <a class="wx-crumbs__space" href="#/overview">${spaceName()}</a>
          <a class="wx-crumbs__parent" data-crumb-parent href="#/studio" hidden></a>
          <a class="wx-crumbs__page" data-crumb-page href="#/overview"><h1 id="af-title">${t('nav.overview')}</h1></a>
          <span class="wx-crumbs__extra" data-crumb-extra hidden></span>
        </nav>
        <div class="wx-top__actions">
          <button type="button" class="wx-search" data-search aria-label="${t('cp.title')}">${icon('search')}<span>${t('wx.top.search')}</span><kbd class="wx-kbd">Ctrl K</kbd></button>
          <div class="af-pop-wrap">
            <button type="button" class="wx-btn wx-btn--primary wx-create" data-pop="create" aria-haspopup="menu" aria-expanded="false" aria-label="${t('wx.create.title')}">${icon('plus')}<span>${t('common.create')}</span></button>
            <div class="af-pop wx-pop wx-pop--create" data-pop-panel="create" hidden>${createMenu()}</div>
          </div>
          <div class="af-pop-wrap">
            <button type="button" class="wx-icon af-bell" data-pop="notif" aria-label="${t('notif.title')}" aria-haspopup="true">${icon('bell')}<em class="af-dot-count" hidden></em></button>
            <div class="af-pop af-pop--notif wx-pop" data-pop-panel="notif" hidden>
              <header><b>${t('notif.title')}</b><button type="button" class="af-link" data-mark-all>${t('notif.markAll')}</button></header>
              <div class="af-notif-list"></div>
              <a class="af-pop__foot" href="#/notifications">${t('common.viewAll')}</a>
            </div>
          </div>
          <div class="af-pop-wrap wx-top__me">
            <button type="button" class="wx-avatar-btn" data-pop="profile" aria-label="${t('nav.profile')}" aria-haspopup="menu"><span class="af-avatar" data-avatar>${initials(name)}</span></button>
            <div class="af-pop af-pop--account af-pop--top wx-pop" data-pop-panel="profile" hidden></div>
          </div>
        </div>
      </header>
      <main id="af-view" class="af-view wx-view" tabindex="-1"></main>
    </div>

    <nav class="wx-tabbar" aria-label="${t('nav.menu')}">
      ${NAV.flatMap((g) => g.items).filter((i) => MOBILE_TABS.includes(i.path)).map((it) => html`
        <a href="#${it.path}" data-path="${it.path}">${ico(it.icon)}<span>${t('wx.tab.' + it.key)}</span></a>`)}
      <button type="button" data-open-nav aria-controls="wx-side">${icon('menu')}<span>${t('common.more')}</span><em class="wx-tabdot af-badge--dot" data-badge="messages" hidden></em></button>
    </nav>
    <input type="file" multiple hidden data-create-file accept=".jpg,.jpeg,.png,.webp,.gif,.avif,.pdf,.txt,.doc,.docx,.zip,.glb,.gltf,.mp4,.mov" />
  </div>`);

  $$('[data-pop]', root).forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); togglePop(b.dataset.pop, b); }));
  $('[data-mark-all]', root).addEventListener('click', async () => {
    const { error } = await markNotificationsRead();
    if (error) { toast(t('errors.generic'), 'err'); return; }
    notifs.forEach((n) => (n.read_at = n.read_at || new Date().toISOString())); unreadNotifs = 0;
    paintNotifs(); paintBadges(); emitNotifs();
  });
  $('[data-theme]', root).addEventListener('click', async () => {
    const next = getTheme() === 'dark' ? 'light' : 'dark';
    applyTheme(next); // repaints the item via the af:theme event
    try { await updateProfile({ theme: next }); } catch (_) { /* the device keeps the choice */ }
  });
  $$('[data-open-nav]', root).forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); closePops(); document.body.classList.add('af-nav-open'); }));
  $$('[data-side-toggle]', root).forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); closePops(); toggleSidebar(); }));
  $$('[data-search]', root).forEach((b) => b.addEventListener('click', () => { document.body.classList.remove('af-nav-open'); closePops(); search(); }));
  $$('[data-sec-toggle]', root).forEach((b) => b.addEventListener('click', () => {
    const s = b.closest('[data-sec]'); const shut = !s.classList.contains('is-closed');
    s.classList.toggle('is-closed', shut); b.setAttribute('aria-expanded', String(!shut));
    const set = closedSecs(); if (shut) set.add(s.dataset.sec); else set.delete(s.dataset.sec);
    try { localStorage.setItem(SEC_CLOSED_KEY, JSON.stringify([...set])); } catch (_) { /* noop */ }
  }));
  $$('[data-open-settings]', root).forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault(); document.body.classList.remove('af-nav-open'); closePops(); openSettingsCenter();
  }));
  $$('[data-open-help]', root).forEach((a) => a.addEventListener('click', () => { document.body.classList.remove('af-nav-open'); closePops(); openHelp(); }));
  $('[data-ws-settings]', root).addEventListener('click', () => { closePops(); document.body.classList.remove('af-nav-open'); openSettingsCenter({ category: 'workspace' }); });
  $$('[data-create]', root).forEach((b) => b.addEventListener('click', () => { closePops(); runCreate(b.dataset.create); }));
  $('[data-create-file]', root).addEventListener('change', onCreateFiles);
  $('[data-close-nav]', root).addEventListener('click', () => document.body.classList.remove('af-nav-open'));
  paintSideToggle(); paintThemeItem();
  if (keepView) $('#af-view', root).replaceWith(keepView);
  paintNotifs(); paintAvatar(); paintBadges(); paintCrumbs(); paintPins();
}

const search = () => openPalette(NAV.flatMap((g) => g.items), { onSettings: () => openSettingsCenter() });

function paintThemeItem() {
  const b = root && $('[data-theme]', root); if (!b) return;
  const dark = getTheme() === 'dark';
  b.innerHTML = String(html`${icon(dark ? 'sun' : 'moon')}<span>${t(dark ? 'wx.side.themeLight' : 'wx.side.themeDark')}</span>`);
  b.dataset.tip = t(dark ? 'wx.side.themeLight' : 'wx.side.themeDark');
}

// ---------------------------------------------------------------------
// «Создать»: real entry points only (builder, AF AI creation modes, moodboards, upload)
// ---------------------------------------------------------------------
export function runCreate(kind) {
  document.body.classList.remove('af-nav-open');
  if (kind === 'project') { projectDialog().then((row) => { if (row) navigate('/projects/' + row.id); }); return undefined; }
  if (kind === 'document') {
    const m = /^\/projects\/([0-9a-f-]{36})$/i.exec(currentPath()); // inside a project → the new document belongs to it
    WS.createDocument({ projectId: m ? m[1] : null }).then((d) => navigate('/documents/' + d.id), (e) => (e.code === 'bad_project' ? WS.createDocument({}).then((d) => navigate('/documents/' + d.id)) : toast(t(e.i18n || 'errors.generic'), 'err', 5000)));
    return undefined;
  }
  if (kind === 'task') { taskDialog().then((r) => { if (r && !r.deleted) toast(t('w3.tk.created'), 'ok', 1500); }); return undefined; }
  if (kind === 'request') return navigate('/builder');
  if (kind === 'moodboard') return navigate('/moodboard');
  if (kind === 'upload') { $('[data-create-file]', root)?.click(); return undefined; }
  const launch = {
    chat: { mode: 'chat' },
    aidoc: { mode: 'create', type: 'document' },
    site: { mode: 'create', type: 'html_component', text: t('wx.create.sitePrefix') },
    slides: { mode: 'create', type: 'document', text: t('wx.create.slidesPrefix') },
  }[kind];
  if (!launch) return undefined;
  setAiLaunch(launch);
  // a new chat is always opened; if AF AI is already open, re-render it so the launch is picked up
  if (currentPath() === '/ai') refreshRoute(); else navigate('/ai');
  return undefined;
}
async function onCreateFiles(e) {
  const input = e.currentTarget; const list = Array.from(input.files || []); input.value = '';
  if (!list.length) return;
  // Phase 3: «Создать → Загрузить файлы» puts files into the workspace (inside the open project, if any)
  const m = /^\/projects\/([0-9a-f-]{36})$/i.exec(currentPath());
  let projectId = null;
  if (m) { try { projectId = (await WS.getProject(m[1]))?.id || null; } catch (_) { projectId = null; } }
  const rows = await uploadMany(list, { projectId });
  if (rows.length) {
    toast(t('wx.create.uploaded', { n: rows.length }), 'ok', 3000);
    window.dispatchEvent(new CustomEvent('af:files-changed'));
  }
}

// ---------------------------------------------------------------------
// Phase 3: «Избранное» in the sidebar — the account's favorites from Supabase (any device)
// ---------------------------------------------------------------------
let favItems = null;
async function loadPinned() {
  if (!auth.user) return;
  try {
    const rows = (await WS.favoriteRows(true)).slice(0, 10);
    const map = await WS.resolveEntities(rows);
    favItems = rows.map((r) => ({ type: r.entity_type, row: map.get(r.entity_type + ':' + r.entity_id) })).filter((x) => x.row);
  } catch (_) { favItems = []; }
  paintPins();
}
const onPins = () => loadPinned();
function paintPins() {
  const box = root && $('[data-pins]', root); if (!box || !auth.user) return;
  if (!favItems) { box.innerHTML = String(html`<p class="wx-side__hint">${t('common.loading')}</p>`); return; }
  if (!favItems.length) { box.innerHTML = String(html`<p class="wx-side__hint">${t('w3.side.favoritesEmpty')}</p>`); return; }
  box.innerHTML = String(html`${favItems.map((x) => { const href = hrefOf(x.type, x.row); return html`<div class="wx-pin">
      <a class="wx-nav__item" href="${href}" data-path="${href.slice(1).split('?')[0]}" data-tip="${titleOf(x.type, x.row)}">${x.type === 'project' ? projectBadge(x.row, 'ws-pico--xs') : typeIcon(x.type)}<span>${titleOf(x.type, x.row)}</span></a>
      <button type="button" class="wx-pin__rm" data-unpin="${x.type}:${x.row.id}" aria-label="${t('w3.c.unfav')}" title="${t('w3.c.unfav')}">${icon('x')}</button></div>`; })}`);
  $$('[data-unpin]', box).forEach((b) => b.addEventListener('click', async (e) => {
    e.preventDefault(); e.stopPropagation();
    const [type, id] = b.dataset.unpin.split(':');
    try { await WS.toggleFavorite(type, id); } catch (err) { toast(t(err.i18n || 'errors.generic'), 'err'); }
  }));
  highlight();
}

// ---------------------------------------------------------------------
// Breadcrumbs: space / (Studio) / page (/ detail title — sent by detail views via 'af:crumb')
// ---------------------------------------------------------------------
let crumbPath = '/overview'; let crumbTitle = 'nav.overview'; let crumbExtra = '';
function paintCrumbs() {
  if (!root) return;
  const nav = navFor(crumbPath);
  const parent = $('[data-crumb-parent]', root); const pg = $('[data-crumb-page]', root); const ex = $('[data-crumb-extra]', root);
  if (!pg) return;
  const hasParent = !!(nav && !nav.group.side);
  parent.hidden = !hasParent;
  if (hasParent) { parent.textContent = t('nav.studio'); parent.href = '#' + nav.group.parent; }
  pg.href = '#' + (nav ? nav.item.path : crumbPath);
  $('#af-title', root).textContent = nav ? label(nav.item) : t(crumbTitle);
  ex.textContent = crumbExtra; ex.hidden = !crumbExtra;
  pg.classList.toggle('is-link', !!crumbExtra);
}
const onCrumb = (e) => { crumbExtra = String(e.detail?.label || '').slice(0, 120); paintCrumbs(); };

function paintIdentity() {
  const p = auth.profile || {};
  const name = p.full_name || auth.user?.email || '';
  $$('.wx-me__who b', root).forEach((b) => (b.textContent = name));
  $$('.wx-me', root).forEach((b) => { b.dataset.tip = name; });
  $$('[data-avatar]', root).forEach((a) => (a.textContent = initials(name)));
  $$('[data-ws-av], .wx-nav__item--space.is-current .wx-mini-av', root).forEach((a) => (a.textContent = initials(name)));
  paintAvatar();
}

function togglePop(name, anchor) {
  const panel = $(`[data-pop-panel="${name}"]`, root);
  if (!panel) return;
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
  if (name !== 'notif') setTimeout(() => $('[role=menuitem]', panel)?.focus({ preventScroll: true }), 60);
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
  const m = /^\/projects\/([\w-]{8,64})$/.exec(path);
  if (m && auth.user) recordVisit(auth.user.id, m[1]);
  const nav = navFor(path);
  document.title = `${nav ? label(nav.item) : t(titleKey)} — AF STUDIO`;
  highlight(path);
  closePops();
}
let lastPath = '/overview';
function highlight(path = lastPath) {
  lastPath = path;
  if (!root) return;
  const side = sidePathFor(path);
  $$('[data-path]', root).forEach((a) => {
    const p = a.dataset.path;
    const on = a.closest('.wx-pin') ? path === p : (side === p || side.startsWith(p + '/'));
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
  const list = root && $('.af-notif-list', root);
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
export const unreadCounts = () => ({ notifications: unreadNotifs, messages: unreadMsgs });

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
