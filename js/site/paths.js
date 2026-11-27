// AF STUDIO 2B — which hash routes belong to the public website (everything else is the workspace).
// Shared by the entry point, the workspace router and the website router. Pure, no DOM.
export const SITE_ROOTS = ['product', 'solutions', 'pricing', 'resources', 'company', 'login', 'signup'];

/** Path part of a hash: '#/pricing/free?x=1' → '/pricing/free'; '' and '#' → '' */
export function hashPath(hash = '') {
  const h = String(hash || '').replace(/^#/, '').split('?')[0];
  if (!h) return '';
  return h.startsWith('/') ? h : '/' + h;
}

/** Public website route? '#/' (site home) and every /product… /signup path. An empty hash is decided by the caller. */
export function isSitePath(path = '') {
  if (path === '/') return true;
  const first = String(path).split('/')[1] || '';
  return SITE_ROOTS.includes(first);
}
export const isSiteHash = (hash) => { const p = hashPath(hash); return p !== '' && isSitePath(p); };

export const AUTH_PATHS = ['/login', '/signup'];
/**
 * 2C: where a signed-out visitor lands when the website is mounted. Pure (unit-tested).
 *   'auth' — show the sign-in / sign-up page (email links, recovery, account switch, a protected workspace link)
 *   'home' — show the start page (first ever visit straight to an auth page, or a workspace path right after signing out)
 *   'keep' — show the page in the address bar
 * A stale "return to the workspace" mark alone never forces the sign-in page.
 */
export function authLanding({ path = '', signedIn = false, forced = false, deepLink = false, signedOut = false, firstVisit = false } = {}) {
  if (signedIn) return 'keep';
  if (forced) return 'auth';
  if (deepLink && !signedOut) return 'auth';
  if (AUTH_PATHS.includes(path)) return firstVisit ? 'home' : 'keep';
  if (path !== '' && !isSitePath(path)) return 'home';
  return 'keep';
}
