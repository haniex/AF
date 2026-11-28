// AF STUDIO — entry point. Nothing of the platform is rendered until the
// session is verified by Supabase Auth on the server.
import { isConfigured } from './config.js';
import { bootstrap, auth } from './core/auth.js';
import { t, applyI18n } from './core/i18n.js';
import { initTheme, applyTheme } from './core/theme.js';
import { route, startRouter, stopRouter } from './core/router.js';
import { $, reducedMotion } from './core/ui.js';
import { applyPrefs } from './core/prefs.js';
import { initFx } from './core/fx.js';
import { initMobile } from './core/mobile.js';
import { loadPreferences, getPreferences, clearPreferences, applySnapshot } from './core/preferences.js';
import { clearUsage } from './core/ai-usage.js';
import { hashPath, isSitePath, isSiteHash } from './site/paths.js';

const ROUTES = [
  ['/overview', () => import('./views/overview.js'), 'nav.overview'],
  ['/recent', () => import('./views/ws-lists.js').then((m) => ({ render: m.renderRecent })), 'nav.recent'],
  ['/portfolio', () => import('./views/portfolio.js'), 'nav.portfolio'],
  ['/portfolio/:id', () => import('./views/portfolio.js'), 'nav.portfolio'],
  ['/services', () => import('./views/services.js'), 'nav.services'],
  ['/ai', () => import('./views/ai.js'), 'nav.assistant'],
  ['/ai/:id', () => import('./views/ai.js'), 'nav.assistant'],
  ['/ai-settings', () => import('./views/ai-providers.js'), 'nav.aiSettings'],
  ['/documents', () => import('./views/ws-library.js').then((m) => ({ render: m.renderDocuments })), 'nav.documents'],
  ['/documents/:id', () => import('./views/ws-doc.js'), 'nav.documents'],
  ['/tasks', () => import('./views/ws-tasks.js'), 'nav.tasks'],
  ['/studio', () => import('./views/studio.js'), 'nav.studio'],
  ['/builder', () => import('./views/builder.js'), 'nav.builder'],
  ['/calculator', () => import('./views/calculator.js'), 'nav.calculator'],
  ['/lab', () => import('./views/lab.js'), 'nav.lab'],
  // Phase 3: workspace projects; an id of a studio order on /projects/:id opens the order page (old links keep working)
  ['/projects', () => import('./views/ws-projects.js'), 'nav.projectsNav'],
  ['/projects/:id', () => import('./views/ws-project.js'), 'nav.projectsNav'],
  ['/orders', () => import('./views/projects.js'), 'nav.orders'],
  ['/orders/files', () => import('./views/files.js'), 'nav.orderFiles'],
  ['/files', () => import('./views/ws-library.js').then((m) => ({ render: m.renderFiles })), 'nav.files'],
  ['/messages', () => import('./views/messages.js'), 'nav.messages'],
  ['/messages/:id', () => import('./views/messages.js'), 'nav.messages'],
  ['/favorites', () => import('./views/ws-lists.js').then((m) => ({ render: m.renderFavorites })), 'nav.favorites'],
  ['/trash', () => import('./views/ws-lists.js').then((m) => ({ render: m.renderTrash })), 'nav.trash'],
  ['/moodboard', () => import('./views/moodboard.js'), 'nav.moodboard'],
  ['/moodboard/:id', () => import('./views/moodboard.js'), 'nav.moodboard'],
  ['/notifications', () => import('./views/notifications.js'), 'nav.inbox'],
  ['/settings', () => import('./views/settings.js'), 'nav.settings'],
];
ROUTES.forEach(([p, l, title]) => route(p, l, { title }));

const boot = $('#af-boot');
const authRoot = $('#af-auth');
const appRoot = $('#af-app');
let shell = null; let access = null;
let mounted = null; // 'site' | 'app' — what is mounted right now

function hideBoot() {
  if (!boot) return;
  boot.classList.add('is-done');
  setTimeout(() => boot.remove(), reducedMotion() ? 0 : 700);
}

/** The public website (also for signed-in visitors of #/, #/pricing …) incl. sign-in / sign-up pages. */
async function showAccess(opts = {}) {
  mounted = 'site';
  appMounted = false;
  if (shell) { stopRouter(); shell.unmountShell(); shell = null; }
  appRoot.hidden = true; appRoot.innerHTML = '';
  access = access || (await import('./auth/access.js'));
  authRoot.hidden = false;
  access.mountAccess(authRoot, { ...opts, signedIn: !!auth.user, onEnter: () => showApp() });
  hideBoot();
}

let appMounted = false;
async function showApp() {
  if (!auth.user) return showAccess();
  if (appMounted) return;
  appMounted = true;
  mounted = 'app';
  if (access) access.unmountAccess();
  authRoot.hidden = true;
  initTheme(); // 2B: the workspace theme (dark by default) — independent from the website theme
  // Phase 1A: dark is the main theme again (owner decision). Version 3.3 switched every account to light
  // once per device (flag af.theme.v33). That forced switch is undone once per device; after that the
  // user's own choice (sun/moon button or Settings) is respected. New accounts get the DB default (dark).
  let undo = false;
  try { undo = localStorage.getItem('af.theme.v33') === '1' && !localStorage.getItem('af.theme.p1a'); localStorage.setItem('af.theme.p1a', '1'); } catch (_) { /* private mode */ }
  if (undo && auth.profile?.theme === 'light') {
    applyTheme('dark');
    import('./core/auth.js').then((x) => x.updateProfile({ theme: 'dark' })).catch(() => {});
  } else if (auth.profile?.theme) applyTheme(auth.profile.theme);
  // 3.0: account preferences (appearance, workspace…) before the shell is painted.
  // Never blocks access: on failure/timeout defaults are used and Settings offers a retry.
  await Promise.race([loadPreferences(auth.user.id), new Promise((r) => setTimeout(r, 3500))]);
  if (!auth.user) return; // signed out meanwhile — the signedout handler already showed AF Access
  shell = shell || (await import('./app/shell.js'));
  import('./components/account-menu.js').then((m) => m.rememberAccount()).catch(() => {});
  appRoot.hidden = false;
  const view = shell.mountShell(appRoot);
  const back = sessionStorage.getItem('af.returnTo');
  sessionStorage.removeItem('af.returnTo');
  if (back && /^#\/[\w\-/?=&%.]*$/.test(back) && back !== location.hash) history.replaceState(null, '', back);
  // Start page applies ONLY when the platform is opened without an explicit route
  // (direct links, returnTo after sign-in, recovery links and reloads keep their route).
  if (!location.hash || location.hash === '#' || isSiteHash(location.hash)) {
    const sp = getPreferences().workspace.start_page;
    history.replaceState(null, '', '#/' + (['overview', 'projects', 'ai', 'portfolio'].includes(sp) ? sp : 'overview'));
  }
  startRouter(view, {
    onRouteChange: (r) => shell.setActive(location.hash.replace(/^#/, '').split('?')[0], r.meta.title),
    onAccessDenied: () => showAccess(),
  });
  hideBoot();
}

document.addEventListener('click', (e) => { if (e.target.closest('[data-reload]')) location.reload(); });

// 2B: one place decides whether a hash belongs to the website or to the workspace.
// Registered before both routers, so it runs first on every change.
const AUTH_PAGES = ['/login', '/signup'];
function onHashChange() {
  const p = hashPath(location.hash);
  const site = p === '' ? !auth.user : isSitePath(p);
  if (auth.user) {
    if (site && AUTH_PAGES.includes(p)) { history.replaceState(null, '', '#/overview'); if (mounted !== 'app') showApp(); return; }
    if (site) { if (mounted !== 'site') showAccess(); return; }
    if (mounted !== 'app') showApp();
    return;
  }
  if (site) { if (mounted !== 'site') showAccess(); return; }
  sessionStorage.setItem('af.returnTo', location.hash); // a workspace link without a session → sign in, then come back
  if (mounted === 'site' && access) access.requireLogin(); else showAccess();
}

(async function start() {
  initTheme();
  applyPrefs();
  applySnapshot(); // visual hint only (no flash); replaced by server data after sign-in
  initFx();
  initMobile();
  applyI18n(document);
  // 2C: remember a workspace link opened right now; a mark left from an earlier visit is dropped
  if (location.hash.startsWith('#/') && !isSiteHash(location.hash)) sessionStorage.setItem('af.returnTo', location.hash);
  else sessionStorage.removeItem('af.returnTo');
  $('#af-boot-text') && ($('#af-boot-text').textContent = t('boot.checking'));
  if (!isConfigured()) return showAccess({ initialMode: 'setup' });

  let res;
  try { res = await bootstrap(); }
  catch (e) { console.error(e); return showAccess({ message: { type: 'err', text: t('errors.network') } }); }

  auth.on('signedout', () => { clearPreferences(); clearUsage(); sessionStorage.removeItem('af.returnTo'); showAccess({ signedOut: true }); });
  window.addEventListener('hashchange', onHashChange);
  auth.on('recovery', () => showAccess({ initialMode: 'reset' }));
  auth.on('signedin', () => { if (!shell) showApp(); });

  if (res.recovery) return showAccess({ initialMode: 'reset' });
  if (res.recoveryFailed) return showAccess({ initialMode: 'resetCode', message: { type: 'info', text: t('access.recoveryOtherBrowser') } });
  if (res.user) return isSiteHash(location.hash) && !AUTH_PAGES.includes(hashPath(location.hash)) ? showAccess() : showApp();
  if (res.urlError) return showAccess({ message: { type: 'err', text: t(res.urlError) } });
  if (res.flow === 'confirm') return showAccess({ message: { type: 'ok', text: t('access.confirmed') } });
  return showAccess();
})();
