// =====================================================================
// AF STUDIO 2B — public website: header with mega menus, mobile navigation, footer,
// a hash router for every public page, light/dark theme of its own, reveal animations
// and interactive product previews. Sign-in / sign-up cards are rendered by auth/access.js
// into the /login and /signup pages (existing Supabase Auth, nothing re-implemented here).
// =====================================================================
import { getLang, setLang, onLang } from '../core/i18n.js';
import { html, raw, $, $$, icon, reducedMotion } from '../core/ui.js';
import { wxIcon } from '../core/wx-icons.js';
import { getSiteTheme, applySiteTheme } from '../core/theme.js';
import { RU } from './content-ru.js';
import { EN } from './content-en.js';
import { preview } from './previews.js';
import { hashPath } from './paths.js';

export const C = () => (getLang() === 'en' ? EN : RU);
const fmt = (s, v = {}) => String(s).replace(/\{(\w+)\}/g, (_, k) => (v[k] ?? ''));

// ---------------------------------------------------------------- icons used only on the website
const I = (d) => raw(`<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`);
const SI = {
  code: I('<path d="m8 8-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14"/>'),
  school: I('<path d="M3 9.5 12 5l9 4.5-9 4.5z"/><path d="M7 11.5v4c1.4 1.3 3.1 2 5 2s3.6-.7 5-2v-4M21 9.5v5"/>'),
  pen: I('<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>'),
  team: I('<circle cx="9" cy="8" r="3"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0"/><path d="M16 5.2a3 3 0 0 1 0 5.6M17.5 14a5 5 0 0 1 3 5"/>'),
  case: I('<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M3 13h18"/>'),
  book: I('<path d="M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h10"/>'),
  map: I('<path d="m9 4-6 2.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5z"/><path d="M9 4v13.5M15 6.5V20"/>'),
  play: I('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9 5 3-5 3z"/>'),
  tier: I('<path d="M12 3.5 20 8v8l-8 4.5L4 16V8z"/><path d="m4 8 8 4.5L20 8M12 12.5v8"/>'),
  af: I('<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8.5 15.5 11 8.5l2.5 7M9.3 13.3h3.4M15 15.5v-7h2.5"/>'),
  burger: I('<path d="M4 7h16M4 12h16M4 17h16"/>'),
  chevDown: I('<path d="m6 9 6 6 6-6"/>'),
};
const ic = (n) => (n.startsWith('s:') ? SI[n.slice(2)] : n.startsWith('wx:') ? wxIcon(n.slice(3)) : icon(n));

// ---------------------------------------------------------------- information architecture (language-independent)
export const MENUS = [
  { id: 'product', feat: '/product', items: [
    ['overview', '/product', 'overview'], ['ai', '/product/ai-workspace', 'ai'], ['projects', '/product/projects', 'projects'],
    ['documents', '/product/documents', 'wx:doc'], ['create', '/product/creation-studio', 'wx:studio'], ['dev', '/product/developer-tools', 's:code'],
    ['lab', '/product/3d-lab', 'lab'], ['collab', '/product/collaboration', 'messages']] },
  { id: 'solutions', feat: 'cta', items: [
    ['individuals', '/solutions/individuals', 'user'], ['students', '/solutions/students', 's:school'], ['creators', '/solutions/creators', 's:pen'],
    ['developers', '/solutions/developers', 's:code'], ['teams', '/solutions/teams', 's:team'], ['business', '/solutions/business', 's:case'],
    ['education', '/solutions/education', 's:book']] },
  { id: 'pricing', feat: '/pricing', items: [
    ['free', '/pricing/free', 's:tier'], ['plus', '/pricing/plus', 's:tier'], ['pro', '/pricing/pro', 's:tier'],
    ['business', '/pricing/business', 's:tier'], ['enterprise', '/pricing/enterprise', 's:tier']] },
  { id: 'resources', feat: '/resources/guides', items: [
    ['docs', '/resources/docs', 's:book'], ['help', '/resources/help', 'help'], ['guides', '/resources/guides', 's:map'],
    ['tutorials', '/resources/tutorials', 's:play'], ['updates', '/resources/updates', 'spark'], ['changelog', '/resources/changelog', 'clock'],
    ['community', '/resources/community', 's:team'], ['api', '/resources/api', 's:code']] },
  { id: 'company', feat: '/company/security', items: [
    ['about', '/company/about', 's:af'], ['vision', '/company/vision', 'eye'], ['contact', '/company/contact', 'messages'],
    ['security', '/company/security', 'shield'], ['privacy', '/company/privacy', 'lock'], ['terms', '/company/terms', 'note']] },
];
/** every public route (unit-tested: all menu items resolve to a real page) */
export const SITE_ROUTES = ['/', '/solutions', '/resources', '/company', '/login', '/signup', ...MENUS.flatMap((m) => m.items.map((i) => i[1]))];

// status · preview · app section
const PRODUCT = {
  overview: ['live', 'workspace', '/overview'], ai: ['live', 'ai', '/ai'], projects: ['live', 'projects', '/projects'],
  documents: ['beta', 'docs', '/documents'], create: ['live', 'create', '/studio'], dev: ['beta', 'code', '/ai'],
  lab: ['live', 'lab', '/lab'], collab: ['beta', 'collab', '/messages'],
};
// status · preview · related product pages
const SOLUTIONS = {
  individuals: ['live', 'workspace', ['overview', 'ai', 'documents']], students: ['live', 'docs', ['ai', 'documents', 'create']],
  creators: ['live', 'create', ['create', 'ai', 'lab']], developers: ['live', 'code', ['dev', 'ai', 'documents']],
  teams: ['soon', 'collab', ['collab', 'projects', 'overview']], business: ['beta', 'projects', ['projects', 'collab', 'documents']],
  education: ['beta', 'lab', ['lab', 'ai', 'documents']],
};
const TIERS = ['free', 'plus', 'pro', 'business', 'enterprise'];
const RES_STATUS = { docs: 'live', help: 'live', guides: 'live', tutorials: 'soon', updates: 'live', changelog: 'live', community: 'soon', api: 'soon' };
const menuItem = (menu, id) => MENUS.find((m) => m.id === menu).items.find((i) => i[0] === id);
const productPath = (id) => menuItem('product', id)[1];

let root = null; let opts = {}; let offLang = null; let onHash = null; let onScroll = null; let onKey = null; let onDocClick = null;
let io = null; let rotate = 0; let hoverTimer = 0; let openMenu = null;

const signedIn = () => !!opts.signedIn;
const ctaPath = () => (signedIn() ? '/overview' : '/signup');
const ctaLabel = (fallback) => (signedIn() ? C().ui.openApp : fallback);

// =====================================================================
// mount / unmount
// =====================================================================
export function mountSite(el, o = {}) {
  unmountSite();
  root = el; opts = o;
  document.body.classList.add('st-on');
  applySiteTheme(getSiteTheme(), { save: false });
  root.innerHTML = '<div class="st' + (reducedMotion() ? '' : ' st-js') + '"><div data-st-chrome></div><main class="st-main" id="st-main" tabindex="-1" data-st-main></main><div data-st-foot></div></div>';
  renderChrome();
  renderRoute();
  onHash = () => renderRoute();
  window.addEventListener('hashchange', onHash);
  offLang = onLang(() => { renderChrome(); renderRoute({ keepScroll: true }); });
  onScroll = () => $('.st-top', root)?.classList.toggle('is-scrolled', window.scrollY > 4);
  window.addEventListener('scroll', onScroll, { passive: true });
  onKey = (e) => { if (e.key === 'Escape') { const was = openMenu; closeMenus(); closeMobile(); if (was) $(`[data-mega="${was}"]`, root)?.focus(); } };
  document.addEventListener('keydown', onKey);
  onDocClick = (e) => { if (openMenu && !e.target.closest('.st-top')) closeMenus(); };
  document.addEventListener('click', onDocClick);
}

export function unmountSite() {
  if (!root) return;
  window.removeEventListener('hashchange', onHash);
  window.removeEventListener('scroll', onScroll);
  document.removeEventListener('keydown', onKey);
  document.removeEventListener('click', onDocClick);
  offLang?.(); offLang = null;
  clearInterval(rotate); clearTimeout(hoverTimer); io?.disconnect(); io = null;
  document.body.classList.remove('st-on', 'st-menu-open');
  root.innerHTML = ''; root = null; openMenu = null;
}

/** Re-render with a new signed-in state (header actions and CTAs). */
export function setSignedIn(v) { opts.signedIn = !!v; if (root) { renderChrome(); renderRoute({ keepScroll: true }); } }

// =====================================================================
// header, mega menus, mobile navigation, footer
// =====================================================================
function renderChrome() {
  const c = C(); const u = c.ui; const dark = getSiteTheme() === 'dark';
  const megaPanel = (m) => {
    const f = c.menu.featured[m.id];
    const featPath = m.feat === 'cta' ? ctaPath() : m.feat;
    return html`<div class="st-mega" id="st-mega-${m.id}" data-mega-panel="${m.id}" hidden>
      <div class="st-wrap st-mega__in">
        <div class="st-mega__grid ${m.items.length > 6 ? 'is-2col' : ''}">${m.items.map(([id, path, ico]) => html`
          <a class="st-mega__item" href="#${path}" data-path="${path}"><span class="st-mega__ico">${ic(ico)}</span>
            <span><b>${c.menu[m.id][id][0]}</b><small>${c.menu[m.id][id][1]}</small></span></a>`)}</div>
        <a class="st-mega__feat" href="#${featPath}"><small>${f[0]}</small><b>${f[1]}</b><span>${f[2]}</span><em>${f[3]} ${icon('arrowR')}</em></a>
      </div></div>`;
  };
  $('[data-st-chrome]', root).innerHTML = String(html`
  <a class="st-skip" href="#${hashPath(location.hash) || '/'}" data-skip>${u.mainNav}</a>
  <header class="st-top ${window.scrollY > 4 ? 'is-scrolled' : ''}">
    <div class="st-wrap st-top__in">
      <a class="st-logo" href="#/" aria-label="AF STUDIO"><span class="st-logo__mark">AF</span><span class="st-logo__name">AF STUDIO</span></a>
      <nav class="st-nav" aria-label="${u.mainNav}"><ul>${MENUS.map((m) => html`<li>
        <button type="button" class="st-nav__btn" data-mega="${m.id}" aria-expanded="false" aria-controls="st-mega-${m.id}">${u.nav[m.id]}${SI.chevDown}</button></li>`)}</ul></nav>
      <div class="st-top__right">
        <div class="st-lang" role="group" aria-label="${u.language}">
          <button type="button" data-st-lang="ru" aria-pressed="${getLang() === 'ru'}" class="${getLang() === 'ru' ? 'is-on' : ''}">RU</button>
          <button type="button" data-st-lang="en" aria-pressed="${getLang() === 'en'}" class="${getLang() === 'en' ? 'is-on' : ''}">EN</button>
        </div>
        <button type="button" class="st-icon" data-st-theme aria-label="${dark ? u.themeLight : u.themeDark}" title="${dark ? u.themeLight : u.themeDark}">${icon(dark ? 'sun' : 'moon')}</button>
        ${signedIn()
    ? html`<a class="st-btn st-btn--primary st-top__cta" href="#/overview">${u.openApp}</a>`
    : html`<a class="st-link pub-signin" href="#/login">${u.login}</a><a class="st-btn st-btn--primary st-top__cta" href="#/signup">${u.getStarted}</a>`}
        <button type="button" class="st-icon st-burger" data-st-burger aria-expanded="false" aria-controls="st-mobile" aria-label="${u.menu}">${SI.burger}</button>
      </div>
    </div>
    ${MENUS.map(megaPanel)}
  </header>
  <div class="st-mobile" id="st-mobile" hidden>
    <div class="st-mobile__in">
      ${MENUS.map((m) => html`<section class="st-mobile__grp">
        <button type="button" class="st-mobile__head" data-mgroup="${m.id}" aria-expanded="false">${u.nav[m.id]}${SI.chevDown}</button>
        <div class="st-mobile__links" hidden>${m.items.map(([id, path, ico]) => html`<a href="#${path}" data-path="${path}">${ic(ico)}<span>${c.menu[m.id][id][0]}</span></a>`)}</div>
      </section>`)}
      <div class="st-mobile__acts">${signedIn()
    ? html`<a class="st-btn st-btn--primary st-btn--lg" href="#/overview">${u.openApp}</a>`
    : html`<a class="st-btn st-btn--primary st-btn--lg" href="#/signup">${u.getStarted}</a><a class="st-btn st-btn--lg" href="#/login">${u.login}</a>`}</div>
    </div>
  </div>`);

  const top = $('.st-top', root);
  $$('[data-mega]', root).forEach((b) => {
    const id = b.dataset.mega;
    b.addEventListener('click', (e) => { e.stopPropagation(); if (openMenu === id) closeMenus(); else openMega(id); });
    b.addEventListener('mouseenter', () => { if (!hoverCapable()) return; clearTimeout(hoverTimer); hoverTimer = setTimeout(() => openMega(id), openMenu ? 0 : 90); });
    b.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown') { e.preventDefault(); openMega(id); $(`[data-mega-panel="${id}"] a`, root)?.focus(); } });
  });
  top.addEventListener('mouseleave', () => { if (!hoverCapable()) return; clearTimeout(hoverTimer); hoverTimer = setTimeout(closeMenus, 160); });
  top.addEventListener('mouseenter', () => clearTimeout(hoverTimer));
  $$('.st-mega', root).forEach((p) => p.addEventListener('mouseenter', () => clearTimeout(hoverTimer)));
  $$('[data-st-lang]', root).forEach((b) => b.addEventListener('click', () => { if (b.dataset.stLang !== getLang()) setLang(b.dataset.stLang); }));
  $('[data-st-theme]', root).addEventListener('click', () => {
    applySiteTheme(getSiteTheme() === 'dark' ? 'light' : 'dark');
    renderChrome(); highlightNav(hashPath(location.hash) || '/');
    $('[data-st-theme]', root)?.focus();
  });
  $('[data-st-burger]', root).addEventListener('click', () => (document.body.classList.contains('st-menu-open') ? closeMobile() : openMobile()));
  $$('[data-mgroup]', root).forEach((b) => b.addEventListener('click', () => {
    const list = b.nextElementSibling; const open = list.hidden;
    list.hidden = !open; b.setAttribute('aria-expanded', String(open));
  }));
  $('[data-skip]', root).addEventListener('click', (e) => { e.preventDefault(); $('[data-st-main]', root)?.focus(); });
  // the footer
  $('[data-st-foot]', root).innerHTML = String(footer());
  $$('[data-st-foot] [data-st-lang]', root).forEach((b) => b.addEventListener('click', () => { if (b.dataset.stLang !== getLang()) setLang(b.dataset.stLang); }));
  // any internal link closes the menus (also when it points to the current page)
  root.querySelectorAll('[data-st-chrome] a[href^="#/"], [data-st-foot] a[href^="#/"]').forEach((a) => a.addEventListener('click', () => { closeMenus(); closeMobile(); }));
}
const hoverCapable = () => window.matchMedia('(hover: hover) and (min-width: 1001px)').matches;

function openMega(id) {
  if (openMenu === id) return;
  closeMenus(true);
  const panel = $(`[data-mega-panel="${id}"]`, root); const btn = $(`[data-mega="${id}"]`, root);
  if (!panel) return;
  openMenu = id;
  panel.hidden = false; btn.setAttribute('aria-expanded', 'true');
  $('.st-top', root).classList.add('is-mega');
  requestAnimationFrame(() => panel.classList.add('is-open'));
}
function closeMenus(instant = false) {
  if (!root) return;
  $$('.st-mega', root).forEach((p) => { p.classList.remove('is-open'); if (instant || reducedMotion()) p.hidden = true; else setTimeout(() => { if (!p.classList.contains('is-open')) p.hidden = true; }, 160); });
  $$('[data-mega]', root).forEach((b) => b.setAttribute('aria-expanded', 'false'));
  $('.st-top', root)?.classList.remove('is-mega');
  openMenu = null;
}
function openMobile() {
  const m = $('#st-mobile', root); m.hidden = false;
  document.body.classList.add('st-menu-open');
  $('[data-st-burger]', root).setAttribute('aria-expanded', 'true');
  $('[data-st-burger]', root).setAttribute('aria-label', C().ui.closeMenu);
  $('[data-st-burger]', root).innerHTML = String(icon('x'));
}
function closeMobile() {
  if (!root || !document.body.classList.contains('st-menu-open')) return;
  const m = $('#st-mobile', root); if (m) m.hidden = true;
  document.body.classList.remove('st-menu-open');
  const b = $('[data-st-burger]', root);
  if (b) { b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-label', C().ui.menu); b.innerHTML = String(SI.burger); }
}

function footer() {
  const c = C(); const u = c.ui;
  const col = (id, extra = '') => { const m = MENUS.find((x) => x.id === id); return html`<div class="st-foot__col"><b>${u.nav[id]}</b>${m.items.map(([k, p]) => html`<a href="#${p}">${c.menu[id][k][0]}</a>`)}${extra}</div>`; };
  return html`<footer class="st-foot">
    <div class="st-wrap st-foot__in">
      <div class="st-foot__brand"><a class="st-logo" href="#/" aria-label="AF STUDIO"><span class="st-logo__mark">AF</span><span class="st-logo__name">AF STUDIO</span></a>
        <p>${u.footer.tagline}</p>
        <div class="st-lang" role="group" aria-label="${u.language}">
          <button type="button" data-st-lang="ru" aria-pressed="${getLang() === 'ru'}" class="${getLang() === 'ru' ? 'is-on' : ''}">RU</button>
          <button type="button" data-st-lang="en" aria-pressed="${getLang() === 'en'}" class="${getLang() === 'en' ? 'is-on' : ''}">EN</button></div></div>
      ${col('product')}${col('solutions')}${col('resources')}
      ${col('company', html`<b class="st-foot__sub">${u.nav.pricing}</b><a href="#/pricing">${C().pricing.compareTitle}</a>`)}
    </div>
    <div class="st-wrap st-foot__bar"><span>${fmt(u.footer.rights, { year: new Date().getFullYear() })}</span><span>${u.footer.note}</span></div>
  </footer>`;
}

function highlightNav(path) {
  if (!root) return;
  const first = '/' + (path.split('/')[1] || '');
  $$('[data-mega]', root).forEach((b) => b.classList.toggle('is-current', first === '/' + b.dataset.mega));
  $$('[data-path]', root).forEach((a) => { const on = a.dataset.path === path; a.classList.toggle('is-current', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
}

// =====================================================================
// router
// =====================================================================
function resolve(path) {
  const c = C(); const seg = path.split('/').filter(Boolean);
  const [a, b] = seg;
  if (!a) return pageHome();
  if (a === 'product') {
    const id = !b ? 'overview' : Object.keys(PRODUCT).find((k) => productPath(k) === path);
    return id && c.product[id] && seg.length <= 2 ? pageProduct(id) : pageNotFound();
  }
  if (a === 'solutions') {
    if (!b) return pageSolutionsIndex();
    return SOLUTIONS[b] && seg.length === 2 ? pageSolution(b) : pageNotFound();
  }
  if (a === 'pricing') return !b || (TIERS.includes(b) && seg.length === 2) ? pagePricing(b || null) : pageNotFound();
  if (a === 'resources') {
    if (!b) return pageResourcesIndex();
    return RES_STATUS[b] && seg.length === 2 ? pageResource(b) : pageNotFound();
  }
  if (a === 'company') {
    const id = b || 'about';
    return c.company[id] && seg.length <= 2 ? pageCompany(id) : pageNotFound();
  }
  if (a === 'login' || a === 'signup') return seg.length === 1 ? pageAuth(a) : pageNotFound();
  return pageNotFound();
}

/** Pure render of a public route (used by unit tests): { id, title, html }. */
export function resolvePage(path) { const r = resolve(path); return { id: r.id, title: r.title || '', html: String(r.html) }; }

function renderRoute({ keepScroll = false } = {}) {
  if (!root) return;
  const path = hashPath(location.hash) || '/';
  closeMenus(true); closeMobile();
  clearInterval(rotate); io?.disconnect();
  const page = resolve(path);
  const main = $('[data-st-main]', root);
  main.innerHTML = String(page.html);
  main.dataset.page = page.id || '';
  document.title = page.title ? `${page.title} — AF STUDIO` : `AF STUDIO — ${C().home.title.replace(/\.$/, '')}`;
  setMeta(page.meta);
  highlightNav(path);
  bindPage(main, page);
  if (!keepScroll) {
    if (page.focusId) requestAnimationFrame(() => document.getElementById(page.focusId)?.scrollIntoView({ block: 'start', behavior: 'auto' }));
    else window.scrollTo(0, 0);
    main.focus({ preventScroll: true });
  }
  if (page.auth) opts.onAuthView?.(page.auth); else opts.onLeaveAuth?.();
}

function setMeta(text = '') {
  let m = document.querySelector('meta[name="description"]');
  if (!m) { m = document.createElement('meta'); m.name = 'description'; document.head.appendChild(m); }
  m.content = text || C().home.meta;
}

// =====================================================================
// shared building blocks
// =====================================================================
const status = (s) => html`<span class="st-status st-status--${s}"><i></i>${C().ui.status[s]}</span>`;
const pageHead = ({ eyebrow, title, lead, st, ctas = true, app = null }) => {
  const u = C().ui;
  return html`<section class="st-phead"><div class="st-wrap st-wrap--narrow">
    <p class="st-eyebrow" data-rv>${eyebrow}</p>
    <h1 class="st-h1" data-rv>${title}</h1>
    <p class="st-lead" data-rv>${lead}</p>
    ${st ? html`<p class="st-statusline" data-rv>${status(st)}<span>${u.statusNote[st]}</span></p>` : ''}
    ${ctas ? html`<div class="st-ctas" data-rv><a class="st-btn st-btn--primary st-btn--lg" href="#${ctaPath()}">${ctaLabel(u.tryFree)}${icon('arrowR')}</a>
      ${app && st !== 'soon' && signedIn() ? html`<a class="st-btn st-btn--lg" href="#${app}">${u.openInApp}</a>` : ''}</div>` : ''}
  </div></section>`;
};
const previewBlock = (kind) => html`<section class="st-pv"><div class="st-wrap st-wrap--wide" data-rv>${preview(kind, C().ui.demo)}<p class="st-demo-note">${C().ui.demo}</p></div></section>`;
const points = (list) => html`<section class="st-sec st-sec--tight"><div class="st-wrap"><div class="st-points">${list.map(([tt, d], i) => html`
  <div class="st-point" data-rv style="--d:${i}"><span class="st-point__n">${String(i + 1).padStart(2, '0')}</span><h3>${tt}</h3><p>${d}</p></div>`)}</div></div></section>`;
const availability = (now, later) => {
  const u = C().ui;
  return html`<section class="st-sec st-sec--tight"><div class="st-wrap"><div class="st-avail" data-rv>
    <div><h3>${status('live')}${u.available}</h3><ul>${now.map((x) => html`<li>${icon('check')}<span>${x}</span></li>`)}</ul></div>
    ${later?.length ? html`<div><h3>${status('soon')}${u.planned}</h3><ul class="is-planned">${later.map((x) => html`<li>${icon('clock')}<span>${x}</span></li>`)}</ul></div>` : ''}
  </div></div></section>`;
};
const related = (items) => {
  const c = C();
  return html`<section class="st-sec st-sec--tight"><div class="st-wrap"><h2 class="st-h3">${c.ui.related}</h2>
    <div class="st-links">${items.map(([menu, id]) => { const [, p, i] = menuItem(menu, id); const [tt, d] = c.menu[menu][id]; return html`
      <a class="st-linkcard" href="#${p}" data-rv><span class="st-mega__ico">${ic(i)}</span><span><b>${tt}</b><small>${d}</small></span>${icon('arrowR')}</a>`; })}</div></div></section>`;
};
const ctaBand = () => {
  const u = C().ui;
  return html`<section class="st-cta"><div class="st-wrap st-cta__in" data-rv>
    <h2 class="st-h2">${u.cta.title}</h2><p>${u.cta.text}</p>
    <div class="st-ctas st-ctas--center"><a class="st-btn st-btn--primary st-btn--lg" href="#${ctaPath()}">${ctaLabel(u.cta.primary)}${icon('arrowR')}</a><a class="st-btn st-btn--lg" href="#/pricing">${u.cta.secondary}</a></div>
  </div></section>`;
};
const faqList = (list) => html`<div class="st-faq">${list.map(([q, a]) => html`<details data-rv><summary>${q}${icon('plus')}</summary><p>${a}</p></details>`)}</div>`;

// =====================================================================
// pages
// =====================================================================
const HERO_TABS = ['workspace', 'ai', 'projects', 'lab'];
const CAPS = [['ai', 'ai'], ['projects', 'projects'], ['documents', 'documents'], ['create', 'create'], ['lab', 'lab'], ['collab', 'collab']];
const AUD = Object.keys(SOLUTIONS);

function pageHome() {
  const c = C(); const h = c.home; const u = c.ui;
  const fKeys = Object.keys(h.formats);
  return { id: 'home', meta: h.meta, html: html`
  <section class="st-hero pub-hero">
    <div class="st-wrap st-hero__copy">
      <p class="st-eyebrow" data-rv>${h.eyebrow}</p>
      <h1 class="st-display" data-rv>${h.title} <span>${h.titleAccent}</span></h1>
      <p class="st-lead st-lead--xl" data-rv>${h.lead}</p>
      <div class="st-ctas st-ctas--center" data-rv>
        <a class="st-btn st-btn--primary st-btn--lg" href="#${ctaPath()}">${ctaLabel(h.ctaPrimary)}${icon('arrowR')}</a>
        <a class="st-btn st-btn--lg" href="#/product">${h.ctaSecondary}</a></div>
      <p class="st-note" data-rv>${h.ctaNote}</p>
    </div>
    <div class="st-wrap st-wrap--wide st-hero__demo" data-rv>
      <div class="st-tabs" role="tablist" aria-label="${u.demo}">${HERO_TABS.map((k, i) => html`<button type="button" role="tab" data-hero-tab="${k}" aria-selected="${i === 0}" class="${i === 0 ? 'is-on' : ''}">${h.tabs[k]}<i></i></button>`)}</div>
      <div class="st-stage" data-hero-stage>${preview('workspace', u.demo)}</div>
      <p class="st-demo-note">${u.demo}</p>
    </div>
  </section>

  <section class="st-strip" aria-hidden="true"><div class="st-wrap"><ul>${h.strip.map((s) => html`<li>${s}</li>`)}</ul></div></section>

  <section class="st-sec"><div class="st-wrap">
    <header class="st-shead" data-rv><h2 class="st-h2">${h.capsTitle}</h2><p class="st-lead">${h.capsLead}</p></header>
    <div class="st-caps">${CAPS.map(([k, pid], i) => { const [, p, ico] = menuItem('product', pid); return html`
      <a class="st-cap" href="#${p}" data-rv style="--d:${i % 3}"><span class="st-cap__ico">${ic(ico)}</span><b>${h.caps[k][0]}</b><p>${h.caps[k][1]}</p><em>${u.learnMore} ${icon('arrowR')}</em></a>`; })}</div>
  </div></section>

  <section class="st-sec st-sec--tint"><div class="st-wrap st-split">
    <div class="st-split__copy" data-rv><p class="st-eyebrow">${h.aiEyebrow}</p><h2 class="st-h2">${h.aiTitle}</h2><p class="st-lead">${h.aiLead}</p>
      <ul class="st-checks">${h.aiPoints.map(([tt, d]) => html`<li>${icon('check')}<span><b>${tt}</b>${d}</span></li>`)}</ul>
      <a class="st-arrow" href="#/product/ai-workspace">${c.menu.product.ai[0]} ${icon('arrowR')}</a></div>
    <div class="st-split__demo" data-rv>${preview('ai', u.demo)}</div>
  </div></section>

  <section class="st-sec"><div class="st-wrap">
    <header class="st-shead" data-rv><p class="st-eyebrow">${h.createEyebrow}</p><h2 class="st-h2">${h.createTitle}</h2><p class="st-lead">${h.createLead}</p></header>
    <div class="st-create" data-rv>
      <div class="st-create__chips" role="tablist" aria-label="${h.createEyebrow}">${fKeys.map((k, i) => html`<button type="button" role="tab" data-format="${k}" aria-selected="${i === 0}" class="${i === 0 ? 'is-on' : ''}">${h.formats[k][0]}</button>`)}</div>
      <div class="st-create__out" data-format-out aria-live="polite">${formatCard(fKeys[0])}</div>
      <p class="st-note st-note--left">${h.createNote} <a class="st-arrow" href="#/product/creation-studio">${c.menu.product.create[0]} ${icon('arrowR')}</a></p>
    </div>
  </div></section>

  <section class="st-sec st-sec--tint"><div class="st-wrap st-split st-split--rev">
    <div class="st-split__copy" data-rv><p class="st-eyebrow">${h.projEyebrow}</p><h2 class="st-h2">${h.projTitle}</h2><p class="st-lead">${h.projLead}</p>
      <ol class="st-stages">${h.stages.map((s, i) => html`<li style="--d:${i}"><i></i><span>${s}</span></li>`)}</ol>
      <a class="st-arrow" href="#/product/projects">${c.menu.product.projects[0]} ${icon('arrowR')}</a></div>
    <div class="st-split__demo" data-rv>${preview('projects', u.demo)}</div>
  </div></section>

  <section class="st-sec"><div class="st-wrap st-split">
    <div class="st-split__copy" data-rv><p class="st-eyebrow">${h.collabEyebrow}</p><h2 class="st-h2">${h.collabTitle}</h2><p class="st-lead">${h.collabLead}</p>
      <ul class="st-checks">${h.collabPoints.map(([tt, d]) => html`<li>${icon('check')}<span><b>${tt}</b>${d}</span></li>`)}</ul>
      <p class="st-statusline">${status('soon')}<span>${h.collabNote}</span></p></div>
    <div class="st-split__demo" data-rv>${preview('collab', u.demo)}</div>
  </div></section>

  <section class="st-sec st-sec--tint"><div class="st-wrap">
    <header class="st-shead" data-rv><h2 class="st-h2">${h.audTitle}</h2><p class="st-lead">${h.audLead}</p></header>
    <div class="st-aud" data-rv>
      <div class="st-aud__tabs" role="tablist" aria-label="${h.audTitle}">${AUD.map((k, i) => html`<button type="button" role="tab" data-aud="${k}" aria-selected="${i === 0}" class="${i === 0 ? 'is-on' : ''}">${ic(menuItem('solutions', k)[2])}<span>${c.menu.solutions[k][0]}</span></button>`)}</div>
      <div class="st-aud__panel" data-aud-out aria-live="polite">${audPanel(AUD[0])}</div>
    </div>
  </div></section>

  <section class="st-sec"><div class="st-wrap st-sec-grid">
    <header class="st-shead st-shead--left" data-rv><p class="st-eyebrow">${h.secEyebrow}</p><h2 class="st-h2">${h.secTitle}</h2><p class="st-lead">${h.secLead}</p>
      <a class="st-arrow" href="#/company/security">${c.menu.company.security[0]} ${icon('arrowR')}</a></header>
    <div class="st-secpts">${h.secPoints.map(([tt, d], i) => html`<div data-rv style="--d:${i}">${icon(['user', 'shield', 'lock', 'settings'][i])}<b>${tt}</b><p>${d}</p></div>`)}</div>
  </div></section>

  <section class="st-sec st-sec--tint"><div class="st-wrap">
    <header class="st-shead" data-rv><h2 class="st-h2">${h.priceTitle}</h2><p class="st-lead">${h.priceLead}</p></header>
    <div class="st-ptease">${TIERS.map((k, i) => html`<a class="st-ptease__item ${k === 'free' ? 'is-live' : ''}" href="#/pricing/${k}" data-rv style="--d:${i}">
      <b>${c.menu.pricing[k][0]}</b>${status(k === 'free' ? 'live' : 'soon')}<span>${k === 'free' ? c.pricing.priceFree : c.pricing.priceTbd}</span><small>${c.pricing.tiers[k][0]}</small></a>`)}</div>
    <p class="st-center" data-rv><a class="st-arrow" href="#/pricing">${c.pricing.compareTitle} ${icon('arrowR')}</a></p>
  </div></section>

  <section class="st-sec"><div class="st-wrap st-wrap--narrow">
    <header class="st-shead" data-rv><h2 class="st-h2">${h.faqTitle}</h2></header>
    ${faqList(h.faq)}
    <p class="st-center" data-rv><a class="st-arrow" href="#/resources/help">${c.menu.resources.help[0]} ${icon('arrowR')}</a></p>
  </div></section>
  ${ctaBand()}` };
}
function formatCard(k) {
  const [name, parts] = C().home.formats[k];
  return html`<div class="st-draft"><div class="st-draft__head"><span>${icon('spark')}AF AI · ${name}</span><em>${C().ui.demo}</em></div>
    ${parts.split(' · ').map((p, i) => html`<div class="st-draft__row" style="--d:${i}"><b>${p}</b><i style="--w:${[78, 92, 64, 84, 56][i % 5]}%"></i><i style="--w:${[52, 70, 44, 60, 38][i % 5]}%"></i></div>`)}</div>`;
}
function audPanel(k) {
  const c = C(); const s = c.solutions[k];
  return html`<div class="st-aud__copy"><h3 class="st-h3">${s.title}</h3><p>${s.lead}</p>
    <ul class="st-checks st-checks--compact">${s.points.map(([tt, d]) => html`<li>${icon('check')}<span><b>${tt}</b>${d}</span></li>`)}</ul>
    <a class="st-arrow" href="#/solutions/${k}">${c.ui.learnMore} ${icon('arrowR')}</a></div>
    <div class="st-aud__demo">${preview(SOLUTIONS[k][1], c.ui.demo)}</div>`;
}

function pageProduct(id) {
  const c = C(); const p = c.product[id]; const [st, pv, app] = PRODUCT[id];
  const others = Object.keys(PRODUCT).filter((k) => k !== id && k !== 'overview');
  const idx = Math.max(0, others.indexOf(id));
  const rel = [0, 1, 2].map((n) => ['product', others[(idx + n) % others.length]]);
  return { id: 'product-' + id, title: c.menu.product[id][0], meta: p.meta, html: html`
    ${pageHead({ eyebrow: p.eyebrow, title: p.title, lead: p.lead, st, app })}
    ${previewBlock(pv)}
    ${points(p.points)}
    ${availability(p.points.map((x) => x[0]), p.planned)}
    ${id === 'overview' ? html`<section class="st-sec st-sec--tight"><div class="st-wrap"><div class="st-caps">${Object.keys(PRODUCT).filter((k) => k !== 'overview').map((k, i) => { const [, path, ico] = menuItem('product', k); return html`
      <a class="st-cap" href="#${path}" data-rv style="--d:${i % 3}"><span class="st-cap__ico">${ic(ico)}</span><b>${c.menu.product[k][0]}</b><p>${c.menu.product[k][1]}</p>${status(PRODUCT[k][0])}</a>`; })}</div></div></section>` : related(rel)}
    ${ctaBand()}` };
}

function pageSolution(id) {
  const c = C(); const s = c.solutions[id]; const [st, pv, rel] = SOLUTIONS[id];
  return { id: 'solution-' + id, title: c.menu.solutions[id][0], meta: s.meta, html: html`
    ${pageHead({ eyebrow: s.eyebrow, title: s.title, lead: s.lead, st })}
    ${previewBlock(pv)}
    ${points(s.points)}
    ${availability(s.points.filter((x) => !/разработке|development/i.test(x[1])).map((x) => x[0]), s.planned)}
    ${related(rel.map((k) => ['product', k]))}
    ${ctaBand()}` };
}
function pageSolutionsIndex() {
  const c = C();
  return { id: 'solutions', title: c.ui.nav.solutions, meta: c.home.audLead, html: html`
    ${pageHead({ eyebrow: c.ui.nav.solutions, title: c.home.audTitle, lead: c.home.audLead })}
    <section class="st-sec st-sec--tight"><div class="st-wrap"><div class="st-caps">${AUD.map((k, i) => html`
      <a class="st-cap" href="#/solutions/${k}" data-rv style="--d:${i % 3}"><span class="st-cap__ico">${ic(menuItem('solutions', k)[2])}</span><b>${c.menu.solutions[k][0]}</b><p>${c.solutions[k].lead}</p>${status(SOLUTIONS[k][0])}</a>`)}</div></div></section>
    ${ctaBand()}` };
}

const CMP = [
  ['work', [['workspace', ['yes', 'yes', 'yes', 'yes', 'yes']], ['projects', ['yes', 'yes', 'yes', 'yes', 'yes']], ['documents', ['yes', 'yes', 'yes', 'yes', 'yes']], ['lab', ['yes', 'yes', 'yes', 'yes', 'yes']], ['mood', ['yes', 'yes', 'yes', 'yes', 'yes']]]],
  ['ai', [['aiDaily', ['d40', 'more', 'ext', 'ext', 'custom']], ['aiModes', ['yes', 'yes', 'yes', 'yes', 'yes']], ['aiWeb', ['yes', 'yes', 'yes', 'yes', 'yes']]]],
  ['files', [['fileSize', ['mb50', 'tbd', 'tbd', 'tbd', 'custom']], ['storage', ['tbd', 'more', 'more', 'more', 'custom']]]],
  ['team', [['teams', ['no', 'no', 'no', 'planned', 'planned']], ['roles', ['no', 'no', 'no', 'planned', 'planned']], ['sso', ['no', 'no', 'no', 'no', 'planned']]]],
  ['support', [['support', ['inApp', 'inApp', 'priority', 'priority', 'dedicated']]]],
];
function pagePricing(focus) {
  const c = C(); const pr = c.pricing;
  const cell = (v, col) => html`<td class="${col > 0 && v !== 'no' ? 'is-pre' : ''} ${v === 'no' ? 'is-no' : ''}">${v === 'yes' ? html`${icon('check')}<span class="sr-only">${pr.vals.yes}</span>` : pr.vals[v]}</td>`;
  return { id: 'pricing', title: focus ? `${c.ui.nav.pricing} · ${c.menu.pricing[focus][0]}` : c.ui.nav.pricing, meta: pr.meta, focusId: focus ? 'tier-' + focus : null, html: html`
    ${pageHead({ eyebrow: pr.eyebrow, title: pr.title, lead: pr.lead, ctas: false })}
    <section class="st-sec st-sec--tight"><div class="st-wrap st-wrap--wide">
      <div class="st-tiers">${TIERS.map((k, i) => { const [desc, inc] = pr.tiers[k]; const live = k === 'free'; return html`
        <article class="st-tier ${live ? 'is-live' : ''} ${focus === k ? 'is-focus' : ''}" id="tier-${k}" data-rv style="--d:${i}">
          <header><h2>${c.menu.pricing[k][0]}</h2>${live ? status('live') : html`<span class="st-pre">${pr.preliminary}</span>`}</header>
          <p class="st-tier__price">${live ? pr.priceFree : pr.priceTbd}</p>
          <p class="st-tier__desc">${desc}</p>
          ${live ? html`<a class="st-btn st-btn--primary" href="#${ctaPath()}">${signedIn() ? c.ui.openApp : pr.choose}</a>` : html`<span class="st-btn is-disabled" aria-disabled="true">${pr.notify}</span>`}
          <ul>${inc.map((x) => html`<li>${icon(live ? 'check' : 'clock')}<span>${x}</span></li>`)}</ul>
        </article>`; })}</div>
    </div></section>
    <section class="st-sec st-sec--tight"><div class="st-wrap st-wrap--wide">
      <h2 class="st-h3" data-rv>${pr.compareTitle}</h2>
      <div class="st-table" data-rv><table>
        <thead><tr><th scope="col"><span class="sr-only">${pr.compareTitle}</span></th>${TIERS.map((k) => html`<th scope="col">${c.menu.pricing[k][0]}${k === 'free' ? '' : html`<small>${pr.preliminary}</small>`}</th>`)}</tr></thead>
        ${CMP.map(([g, rows]) => html`<tbody><tr class="st-table__grp"><th colspan="6" scope="colgroup">${pr.groups[g]}</th></tr>
          ${rows.map(([r, vals]) => html`<tr><th scope="row">${pr.rows[r]}</th>${vals.map((v, i) => cell(v, i))}</tr>`)}</tbody>`)}
      </table></div>
      <p class="st-note st-note--left" data-rv>${pr.compareNote}</p>
    </div></section>
    <section class="st-sec st-sec--tight"><div class="st-wrap st-wrap--narrow">${faqList(pr.faq)}</div></section>
    ${ctaBand()}` };
}

function pageResourcesIndex() {
  const c = C(); const r = c.resources.index;
  return { id: 'resources', title: c.ui.nav.resources, meta: r.meta, html: html`
    ${pageHead({ eyebrow: r.eyebrow, title: r.title, lead: r.lead, ctas: false })}
    <section class="st-sec st-sec--tight"><div class="st-wrap"><div class="st-caps st-caps--4">${MENUS[3].items.map(([k, p, ico], i) => html`
      <a class="st-cap" href="#${p}" data-rv style="--d:${i % 4}"><span class="st-cap__ico">${ic(ico)}</span><b>${c.menu.resources[k][0]}</b><p>${c.menu.resources[k][1]}</p>${status(RES_STATUS[k])}</a>`)}</div></div></section>
    ${ctaBand()}` };
}
function pageResource(id) {
  const c = C(); const r = c.resources[id]; const st = RES_STATUS[id];
  let body = '';
  if (id === 'docs') body = html`<div class="st-docs">${r.sections.map(([tt, d], i) => html`<section data-rv><span class="st-point__n">${String(i + 1).padStart(2, '0')}</span><h2>${tt}</h2><p>${d}</p></section>`)}</div>`;
  else if (id === 'help') body = faqList(r.faq);
  else if (id === 'guides') body = html`<div class="st-guides">${r.list.map(([tt, steps]) => html`<article data-rv><h2>${tt}</h2><ol>${steps.map((s) => html`<li>${s}</li>`)}</ol></article>`)}</div>`;
  else if (id === 'updates') body = html`<div class="st-updates">${r.list.map(([tt, d]) => html`<article data-rv><span class="st-dotline"></span><h2>${tt}</h2><p>${d}</p></article>`)}</div>`;
  else if (id === 'changelog') body = html`<ol class="st-log">${r.list.map(([v, items]) => html`<li data-rv><b>${v}</b><ul>${items.map((x) => html`<li>${x}</li>`)}</ul></li>`)}</ol>`;
  else body = html`<div class="st-avail st-avail--one" data-rv><div><h3>${status('soon')}${c.ui.planned}</h3><ul class="is-planned">${r.list.map((x) => html`<li>${icon('clock')}<span>${x}</span></li>`)}</ul></div></div>`;
  const others = MENUS[3].items.filter(([k]) => k !== id).slice(0, 3).map(([k]) => ['resources', k]);
  return { id: 'resource-' + id, title: c.menu.resources[id][0], meta: r.meta, html: html`
    ${pageHead({ eyebrow: r.eyebrow, title: r.title, lead: r.lead, st, ctas: false })}
    <section class="st-sec st-sec--tight"><div class="st-wrap st-wrap--narrow">${body}</div></section>
    ${related(others)}
    ${ctaBand()}` };
}

function pageCompany(id) {
  const c = C(); const p = c.company[id];
  const extra = id === 'contact' ? html`<div class="st-ctas" data-rv>${signedIn()
    ? html`<a class="st-btn st-btn--primary st-btn--lg" href="#/messages">${icon('messages')}${c.menu.product.collab[0]}</a>`
    : html`<a class="st-btn st-btn--primary st-btn--lg" href="#/signup">${c.ui.cta.primary}</a><a class="st-btn st-btn--lg" href="#/login">${c.ui.login}</a>`}</div>` : '';
  const others = MENUS[4].items.filter(([k]) => k !== id).slice(0, 3).map(([k]) => ['company', k]);
  return { id: 'company-' + id, title: c.menu.company[id][0], meta: p.meta, html: html`
    ${pageHead({ eyebrow: p.eyebrow, title: p.title, lead: p.lead, ctas: false })}
    <section class="st-sec st-sec--tight"><div class="st-wrap st-wrap--narrow">
      <div class="st-docs">${p.sections.map(([tt, d], i) => html`<section data-rv><span class="st-point__n">${String(i + 1).padStart(2, '0')}</span><h2>${tt}</h2><p>${d}</p></section>`)}</div>
      ${extra}
    </div></section>
    ${related(others)}
    ${id === 'contact' ? '' : ctaBand()}` };
}

function pageAuth(kind) {
  const c = C(); const a = c.auth; const signup = kind === 'signup';
  return { id: 'auth-' + kind, auth: kind, title: signup ? a.signupEyebrow : a.loginEyebrow, meta: signup ? a.signupLead : a.loginLead, html: html`
    <section class="st-auth"><div class="st-wrap st-auth__in">
      <div class="st-auth__copy">
        <p class="st-eyebrow">${signup ? a.signupEyebrow : a.loginEyebrow}</p>
        <h1 class="st-h1">${signup ? a.signupTitle : a.loginTitle}</h1>
        <p class="st-lead">${signup ? a.signupLead : a.loginLead}</p>
        ${signup ? html`<ol class="st-auth__steps">${a.steps.map(([tt, d], i) => html`<li><span>${i + 1}</span><b>${tt}</b><small>${d}</small></li>`)}</ol>`
    : html`<ul class="st-checks st-checks--compact">${a.perks.map((x) => html`<li>${icon('check')}<span>${x}</span></li>`)}</ul>`}
        <p class="st-auth__links"><a class="st-arrow" href="#/pricing">${c.ui.nav.pricing} ${icon('arrowR')}</a><a class="st-arrow" href="#/company/privacy">${c.menu.company.privacy[0]} ${icon('arrowR')}</a></p>
      </div>
      <div class="acc-card st-auth__card" role="region" aria-live="polite">
        <div class="acc-card__body"></div>
        <p class="acc-secure">${icon('shield')}<span data-secure-note></span></p>
      </div>
    </div></section>` };
}

function pageNotFound() {
  const u = C().ui;
  return { id: 'not-found', title: u.notFound.title, meta: u.notFound.text, html: html`
    <section class="st-phead st-404"><div class="st-wrap st-wrap--narrow"><p class="st-eyebrow">404</p><h1 class="st-h1">${u.notFound.title}</h1><p class="st-lead">${u.notFound.text}</p>
      <div class="st-ctas"><a class="st-btn st-btn--primary st-btn--lg" href="#/">${u.notFound.home}</a><a class="st-btn st-btn--lg" href="#/resources/help">${C().menu.resources.help[0]}</a></div></div></section>` };
}

// =====================================================================
// behaviour of the rendered page
// =====================================================================
function bindPage(main) {
  // reveal on scroll
  const rv = $$('[data-rv]', main);
  $$('[data-tl]', main).forEach((e) => e.style.setProperty('--tl', e.dataset.tl));
  if (reducedMotion() || typeof IntersectionObserver === 'undefined') rv.forEach((e) => e.classList.add('is-in'));
  else {
    io = new IntersectionObserver((ents) => ents.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); } }), { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    rv.forEach((e) => io.observe(e));
  }

  // hero product tabs (auto-advance until the visitor picks one)
  const stage = $('[data-hero-stage]', main);
  if (stage) {
    const tabs = $$('[data-hero-tab]', main);
    let cur = 0; let paused = false;
    const show = (i, user = false) => {
      cur = (i + tabs.length) % tabs.length;
      tabs.forEach((b, k) => { b.classList.toggle('is-on', k === cur); b.setAttribute('aria-selected', String(k === cur)); b.classList.remove('is-run'); });
      stage.classList.remove('is-swap'); void stage.offsetWidth; stage.classList.add('is-swap');
      stage.innerHTML = String(preview(tabs[cur].dataset.heroTab, C().ui.demo));
      $$('[data-tl]', stage).forEach((e) => e.style.setProperty('--tl', e.dataset.tl));
      $('.sp', stage)?.classList.add('is-in');
      if (user) { clearInterval(rotate); rotate = 0; } else if (!reducedMotion()) { void tabs[cur].offsetWidth; tabs[cur].classList.add('is-run'); }
    };
    tabs.forEach((b, i) => b.addEventListener('click', () => show(i, true)));
    $('.st-tabs', main).addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault(); show(cur + (e.key === 'ArrowRight' ? 1 : -1), true); tabs[cur].focus();
    });
    $('.sp', stage)?.classList.add('is-in');
    if (!reducedMotion()) {
      tabs[0].classList.add('is-run');
      const demo = stage.closest('.st-hero__demo');
      demo.addEventListener('mouseenter', () => { paused = true; });
      demo.addEventListener('mouseleave', () => { paused = false; });
      rotate = setInterval(() => { if (!paused && !document.hidden) show(cur + 1); }, 7000);
    }
  }
  // creation formats
  const fOut = $('[data-format-out]', main);
  if (fOut) $$('[data-format]', main).forEach((b) => b.addEventListener('click', () => {
    $$('[data-format]', main).forEach((x) => { const on = x === b; x.classList.toggle('is-on', on); x.setAttribute('aria-selected', String(on)); });
    fOut.innerHTML = String(formatCard(b.dataset.format));
  }));
  // audiences
  const aOut = $('[data-aud-out]', main);
  if (aOut) $$('[data-aud]', main).forEach((b) => b.addEventListener('click', () => {
    $$('[data-aud]', main).forEach((x) => { const on = x === b; x.classList.toggle('is-on', on); x.setAttribute('aria-selected', String(on)); });
    aOut.innerHTML = String(audPanel(b.dataset.aud));
    $('.sp', aOut)?.classList.add('is-in');
    $$('[data-tl]', aOut).forEach((e) => e.style.setProperty('--tl', e.dataset.tl));
  }));
  // previews inside already visible containers play their line animation once revealed
  $$('[data-rv] .sp', main).forEach((sp) => {
    const host = sp.closest('[data-rv]');
    if (host.classList.contains('is-in')) sp.classList.add('is-in');
    else if (io) { const o = new IntersectionObserver((e) => { if (e[0].isIntersecting) { sp.classList.add('is-in'); o.disconnect(); } }, { threshold: 0.2 }); o.observe(sp); }
  });
}
