// Theme (light / dark). Own storage key: independent from the old site on the same domain.
const KEY = 'af.theme';
export const getTheme = () => (document.body.classList.contains('light') ? 'light' : 'dark');
export function applyTheme(theme) {
  const v = theme === 'light' ? 'light' : 'dark';
  document.body.classList.remove('light', 'dark');
  document.body.classList.add(v);
  localStorage.setItem(KEY, v);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = v === 'dark' ? '#111113' : '#fbfbfa';
  window.dispatchEvent(new CustomEvent('af:theme', { detail: v }));
}
// 2B: the public website has its own theme (light by default) and its own key, so switching it
// never changes the workspace theme (dark by default, key af.theme) and vice versa.
const SITE_KEY = 'af.site.theme';
export const getSiteTheme = () => { try { return localStorage.getItem(SITE_KEY) === 'dark' ? 'dark' : 'light'; } catch (_) { return 'light'; } };
export function applySiteTheme(theme, { save = true } = {}) {
  const v = theme === 'dark' ? 'dark' : 'light';
  document.body.classList.remove('light', 'dark');
  document.body.classList.add(v);
  if (save) { try { localStorage.setItem(SITE_KEY, v); } catch (_) { /* private mode */ } }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = v === 'dark' ? '#111113' : '#ffffff';
}
export function initTheme() { applyTheme(localStorage.getItem(KEY) || 'dark'); } // Phase 1A: dark is the main theme (owner decision), light stays available
