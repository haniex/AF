// AF ACCESS 3.3 — the public presentation page (real works, services, about, contacts)
// and the sign-in / registration sheet. The platform itself stays behind Supabase Auth.
import { t, getLang, setLang, onLang } from '../core/i18n.js';
import { html, raw, $, $$, icon, modal, setBusy, reducedMotion , sleep } from '../core/ui.js';
import { CONFIG, isConfigured } from '../config.js';
import { WORKS, SERVICES } from '../data/works.js';
import { ABOUT } from '../data/about.js';
import {
  signIn, signUp, resendConfirmation, requestPasswordReset, completePasswordReset, verifyRecoveryCode, signInWithGoogle, authErrorKey,
} from '../core/auth.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
let root = null; let offLang = null; let sheetOpen = false; let slide = 0; let onDocKey = null; let mode = 'login'; let pendingEmail = '';
let resendTimer = null; let onEnterCb = () => {}; let flash = null;
let googleOn = CONFIG.FEATURES.googleOAuth === true;
let ui = null;
let googleChecked = false;

/** Ask Supabase Auth which providers are enabled (public endpoint, anon key). */
async function detectGoogle() {
  if (googleChecked || CONFIG.FEATURES.googleOAuth !== 'auto' || !isConfigured()) return;
  googleChecked = true;
  try {
    const r = await fetch(CONFIG.SUPABASE_URL.replace(/\/$/, '') + '/auth/v1/settings', { headers: { apikey: CONFIG.SUPABASE_ANON_KEY } });
    const j = await r.json();
    if (j?.external?.google) {
      googleOn = true;
      const typed = root && Array.from(root.querySelectorAll('.acc-form input:not([type=checkbox]):not([type=hidden])')).some((i) => i.value);
      if (!typed && (mode === 'login' || mode === 'register')) renderCard();
    }
  } catch (_) { /* provider list is optional */ }
}

export function mountAccess(el, { initialMode = 'login', message = null, onEnter } = {}) {
  root = el; onEnterCb = onEnter || onEnterCb;
  mode = !isConfigured() ? 'setup' : initialMode;
  flash = message;
  // 3.0: "Switch / add account" from the account menu → friendly hint + prefilled email
  const sw = sessionStorage.getItem('af.switch');
  if (sw) { sessionStorage.removeItem('af.switch'); if (!flash && mode === 'login') flash = { type: 'info', text: t('acct.switchFlash') }; }
  // the sign-in sheet opens by itself when the visitor came for the platform (a protected link, an email link, a message)
  sheetOpen = mode !== 'login' || !!flash || !!sw || !!sessionStorage.getItem('af.returnTo');
  document.body.classList.add('af-access-on');
  root.innerHTML = '<div class="acc-ui"></div>';
  ui = root.querySelector('.acc-ui');
  renderShell();
  offLang = onLang(() => { renderShell(); });
  onDocKey = (e) => { if (e.key === 'Escape' && sheetOpen && mode !== 'entering' && !document.querySelector('.af-modal')) closeSheet(); };
  document.addEventListener('keydown', onDocKey);
  detectGoogle();
}

export function unmountAccess() {
  offLang?.(); offLang = null;
  if (onDocKey) document.removeEventListener('keydown', onDocKey); onDocKey = null;
  clearInterval(resendTimer);
  if (root) root.innerHTML = '';
  document.body.classList.remove('af-access-on', 'af-no-scroll');
}

const L = (o, k) => o?.[`${k}_${getLang()}`] || o?.[`${k}_ru`] || '';
const CAT = { product: 'pub.catProduct', arch: 'pub.catArch', character: 'pub.catCharacter', motion: 'pub.catMotion' };
const FEATURED = WORKS.slice(0, 4);
const ARROW_L = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>';
const ARROW_R = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';

function renderShell() {
  const c = CONFIG.CONTACTS || {};
  const tg = String(c.telegram || '').replace(/^@/, '');
  ui.innerHTML = String(html`
  <div class="acc theme-light" data-mode="${mode}">
    <header class="pub-top">
      <a class="pub-logo" href="./" aria-label="AF STUDIO"><b>AF</b><span>STUDIO</span></a>
      <nav class="pub-nav" aria-label="${t('pub.navLabel')}">
        <a href="#works" data-scroll="works">${t('pub.works')}</a><a href="#services" data-scroll="services">${t('pub.services')}</a>
        <a href="#about" data-scroll="about">${t('pub.about')}</a><a href="#contact" data-scroll="contact">${t('pub.contact')}</a>
      </nav>
      <div class="pub-top__right">
        <div class="pub-lang" role="group" aria-label="Language">
          <button type="button" data-lang="ru" aria-pressed="${getLang() === 'ru'}" class="${getLang() === 'ru' ? 'is-on' : ''}">RU</button>
          <button type="button" data-lang="en" aria-pressed="${getLang() === 'en'}" class="${getLang() === 'en' ? 'is-on' : ''}">EN</button>
        </div>
        <button type="button" class="pub-signin" data-auth="login">${t('pub.signIn')}</button>
      </div>
    </header>

    <main class="pub">
      <section class="pub-hero">
        <p class="pub-eyebrow">${t('pub.eyebrow')}</p>
        <h1>${t('pub.title1')}<br />${t('pub.title2')}</h1>
        <p class="pub-lead">${t('pub.lead')}</p>
        <div class="pub-cta">
          <a href="#works" data-scroll="works" class="pub-link pub-link--line">${t('pub.seeWorks')} <span aria-hidden="true">↓</span></a>
          <a href="#contact" data-scroll="contact" class="pub-link">${t('pub.discuss')} <span aria-hidden="true">↗</span></a>
        </div>
      </section>

      <section class="pub-feature" aria-roledescription="carousel" aria-label="${t('pub.featured')}">
        <div class="pub-feature__img">${FEATURED.map((w, i) => html`<img src="${w.cover}" alt="${L(w, 'title')}" ${i === 0 ? '' : 'loading="lazy"'} class="${i === slide ? 'is-on' : ''}" data-slide="${i}" decoding="async" />`)}</div>
        <div class="pub-feature__bar">
          <div><small data-f-cat></small><b data-f-title></b></div>
          <div class="pub-feature__nav"><span class="af-num" data-f-count></span>
            <button type="button" data-f-prev aria-label="${t('pub.prev')}">${raw(ARROW_L)}</button>
            <button type="button" data-f-next aria-label="${t('pub.next')}">${raw(ARROW_R)}</button></div>
        </div>
      </section>

      <section class="pub-sec" id="works">
        <header class="pub-sec__head"><h2>${t('pub.works')}</h2><p>${t('pub.worksSub')}</p></header>
        <div class="pub-works">${WORKS.map((w, i) => html`
          <button type="button" class="pub-work ${i % 3 === 0 ? 'is-wide' : ''}" data-work="${w.id}">
            <span class="pub-work__img"><img src="${w.cover}" alt="${L(w, 'title')}" loading="lazy" decoding="async" /></span>
            <span class="pub-work__cap"><b>${L(w, 'title')}</b><small>${t(CAT[w.category])} · ${w.year}</small></span>
          </button>`)}</div>
      </section>

      <section class="pub-sec" id="services">
        <header class="pub-sec__head"><h2>${t('pub.services')}</h2></header>
        <ol class="pub-services">${SERVICES.map((s) => html`<li><h3>${L(s, 'title')}</h3><p>${L(s, 'desc')}</p></li>`)}</ol>
      </section>

      <section class="pub-sec pub-about" id="about">
        <header class="pub-sec__head"><h2>${t('pub.about')}</h2></header>
        <div class="pub-about__body">
          <p class="pub-about__lead">${ABOUT.lead[getLang()] || ABOUT.lead.ru}</p>
          <p>${ABOUT.text[getLang()] || ABOUT.text.ru}</p>
          <p class="pub-tools"><span>${t('pub.tools')}</span> ${ABOUT.tools.join(' · ')}</p>
        </div>
      </section>

      <section class="pub-sec pub-contact" id="contact">
        <header class="pub-sec__head"><h2>${t('pub.contactTitle')}</h2><p>${t('pub.contactSub')}</p></header>
        <div class="pub-contact__links">
          ${c.email ? html`<a href="mailto:${c.email}"><small>Email</small><b>${c.email}</b></a>` : ''}
          ${tg ? html`<a href="https://t.me/${tg}" target="_blank" rel="noopener noreferrer"><small>Telegram</small><b>@${tg}</b></a>` : ''}
          ${c.phone ? html`<a href="tel:${String(c.phone).replace(/[^\d+]/g, '')}"><small>${t('pub.phone')}</small><b>${c.phone}</b></a>` : ''}
        </div>
        <div class="pub-cta pub-cta--left">
          <button type="button" class="pub-btn" data-auth="register">${t('pub.createAccount')}</button>
          <button type="button" class="pub-link" data-auth="login">${t('pub.haveAccount')}</button>
        </div>
      </section>
    </main>

    <footer class="pub-foot">
      <span>© ${new Date().getFullYear()} AF STUDIO · ${t('pub.author')}</span>
      <span><button type="button" class="pub-link" data-legal="terms">${t('legal.terms')}</button> · <button type="button" class="pub-link" data-legal="privacy">${t('legal.privacy')}</button></span>
    </footer>

    <div class="acc-sheet" ${sheetOpen ? '' : 'hidden'} role="dialog" aria-modal="true" aria-label="AF STUDIO">
      <div class="acc-sheet__backdrop" data-sheet-close></div>
      <div class="acc-card" role="region" aria-live="polite">
        <button type="button" class="af-icon-btn acc-sheet__x" data-sheet-close aria-label="${t('common.close')}">${icon('x')}</button>
        <div class="acc-card__body"></div>
        <p class="acc-secure">${icon('shield')}<span>${t('access.secureNote')}</span></p>
      </div>
    </div>
  </div>`);

  $$('[data-lang]', root).forEach((b) => b.addEventListener('click', () => setLang(b.dataset.lang)));
  $$('[data-legal]', root).forEach((b) => b.addEventListener('click', () => openLegal(b.dataset.legal)));
  $$('[data-scroll]', root).forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault(); // anchors must not touch the hash: it belongs to the platform router
    document.getElementById(a.dataset.scroll)?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
  }));
  $$('[data-auth]', root).forEach((b) => b.addEventListener('click', () => openSheet(b.dataset.auth)));
  $$('[data-sheet-close]', root).forEach((b) => b.addEventListener('click', closeSheet));
  $$('[data-work]', root).forEach((b) => b.addEventListener('click', () => openWork(b.dataset.work)));
  $('[data-f-prev]', root).addEventListener('click', () => setSlide(slide - 1));
  $('[data-f-next]', root).addEventListener('click', () => setSlide(slide + 1));
  setSlide(slide);
  renderCard();
  if (sheetOpen) document.body.classList.add('af-no-scroll');
}

function setSlide(i) {
  slide = (i + FEATURED.length) % FEATURED.length;
  const w = FEATURED[slide];
  $$('[data-slide]', root).forEach((img) => img.classList.toggle('is-on', +img.dataset.slide === slide));
  $('[data-f-cat]', root).textContent = `${t(CAT[w.category])} · ${w.year}`;
  $('[data-f-title]', root).textContent = L(w, 'title');
  $('[data-f-count]', root).textContent = `${String(slide + 1).padStart(2, '0')} / ${String(FEATURED.length).padStart(2, '0')}`;
}

function openSheet(m) {
  if (m && m !== mode && ['login', 'register'].includes(m)) { mode = m; }
  sheetOpen = true;
  const sh = $('.acc-sheet', root); sh.hidden = false;
  document.body.classList.add('af-no-scroll');
  renderCard();
}
function closeSheet() {
  sheetOpen = false;
  const sh = $('.acc-sheet', root); if (sh) sh.hidden = true;
  document.body.classList.remove('af-no-scroll');
  if (!['login', 'register'].includes(mode)) { mode = 'login'; flash = null; }
  $('[data-auth="login"]', root)?.focus();
}

function openWork(id) {
  const w = WORKS.find((x) => x.id === id); if (!w) return;
  const body = document.createElement('div');
  body.className = 'pub-lightbox';
  body.innerHTML = String(html`
    <div class="pub-lightbox__imgs">${(w.gallery.length ? w.gallery : [w.cover]).map((src) => html`<img src="${src}" alt="${L(w, 'title')}" loading="lazy" decoding="async" />`)}</div>
    <p class="pub-lightbox__lead">${L(w, 'lead')}</p>
    <dl class="props">
      <div><dt>${t('pub.category')}</dt><dd>${t(CAT[w.category])}</dd></div>
      <div><dt>${t('pub.year')}</dt><dd>${w.year}</dd></div>
      <div><dt>${t('pub.toolsShort')}</dt><dd>${w.tools.join(', ')}</dd></div>
      ${L(w, 'time') ? html`<div><dt>${t('pub.time')}</dt><dd>${L(w, 'time')}</dd></div>` : ''}
      ${L(w, 'result') ? html`<div><dt>${t('pub.result')}</dt><dd>${L(w, 'result')}</dd></div>` : ''}
    </dl>`);
  modal({ title: L(w, 'title'), size: 'xl', body, actions: [{ label: t('common.close'), value: null }, { label: t('pub.discuss'), primary: true, onClick: (_, close) => { close(null); setTimeout(() => document.getElementById('contact')?.scrollIntoView({ behavior: 'smooth' }), 240); return false; } }] });
}

// ---------------------------------------------------------------------
// Card views
// ---------------------------------------------------------------------
function renderCard() {
  const body = $('.acc-card__body', root);
  $('.acc', root).dataset.mode = mode;
  clearInterval(resendTimer);
  const tabs = (mode === 'login' || mode === 'register') ? html`
    <div class="acc-tabs" role="tablist">
      <button type="button" role="tab" data-tab="login" aria-selected="${mode === 'login'}" class="${mode === 'login' ? 'is-on' : ''}">${t('access.login')}</button>
      <button type="button" role="tab" data-tab="register" aria-selected="${mode === 'register'}" class="${mode === 'register' ? 'is-on' : ''}">${t('access.register')}</button>
      <span class="acc-tabs__ink" style="transform:translateX(${mode === 'register' ? '100%' : '0'})"></span>
    </div>` : '';
  const views = { login: viewLogin, register: viewRegister, forgot: viewForgot, reset: viewReset, resetCode: viewResetCode, confirm: viewConfirm, setup: viewSetup, entering: viewEntering };
  body.innerHTML = String(html`${tabs}${flash ? html`<div class="acc-flash acc-flash--${flash.type || 'info'}" role="status">${flash.text}</div>` : ''}<div class="acc-view">${views[mode]()}</div>`);
  flash = null;
  $$('[data-tab]', body).forEach((b) => b.addEventListener('click', () => { if (b.dataset.tab !== mode) { mode = b.dataset.tab; renderCard(); } }));
  $$('[data-go]', body).forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); mode = b.dataset.go; renderCard(); }));
  $$('[data-legal]', body).forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); openLegal(b.dataset.legal); }));
  $$('.acc-eye', body).forEach(bindEye);
  bindForms(body);
  setTimeout(() => $('input:not([type=checkbox])', body)?.focus({ preventScroll: true }), 80);
}

const field = (id, label, type = 'text', attrs = '') => html`
  <div class="acc-field">
    <input id="${id}" name="${id}" type="${type}" placeholder=" " ${raw(attrs)} aria-describedby="${id}-err" />
    <label for="${id}">${label}</label>
    ${type === 'password' ? html`<button type="button" class="acc-eye" aria-label="${t('access.showPwd')}" data-for="${id}">${icon('eye')}</button>` : ''}
    <p class="acc-err" id="${id}-err" role="alert"></p>
  </div>`;

const prefillEmail = () => {
  const v = sessionStorage.getItem('af.loginEmail') || '';
  sessionStorage.removeItem('af.loginEmail');
  return /^[^\s@"<>]+@[^\s@"<>]+$/.test(v) ? v.slice(0, 254) : '';
};

function viewLogin() {
  return html`
    <h2 class="acc-h">${t('access.welcomeBack')}</h2><p class="acc-sub">${t('access.loginSub')}</p>
    <form class="acc-form" data-form="login" novalidate>
      ${field('email', t('access.email'), 'email', `autocomplete="email" inputmode="email" required maxlength="254" value="${prefillEmail()}"`)}
      ${field('password', t('access.password'), 'password', 'autocomplete="current-password" required maxlength="128"')}
      <div class="acc-row">
        <label class="acc-check"><input type="checkbox" name="remember" checked /><span class="acc-check__box">${icon('check')}</span><span>${t('access.remember')}</span></label>
        <button type="button" class="acc-link" data-go="forgot">${t('access.forgot')}</button>
      </div>
      <p class="acc-form-err" role="alert"></p>
      <button class="acc-btn" type="submit"><span>${t('access.loginBtn')}</span>${icon('arrowR')}</button>
      ${googleBtn()}
      <p class="acc-switch">${t('access.noAccount')} <button type="button" class="acc-link" data-go="register">${t('access.toRegister')}</button></p>
    </form>`;
}

function viewRegister() {
  const consent = t('access.consent').split(/(\{terms\}|\{privacy\})/).map((p) =>
    p === '{terms}' ? html`<button type="button" class="acc-link" data-legal="terms">${t('access.terms')}</button>`
      : p === '{privacy}' ? html`<button type="button" class="acc-link" data-legal="privacy">${t('access.privacy')}</button>` : p);
  return html`
    <h2 class="acc-h">${t('access.createTitle')}</h2><p class="acc-sub">${t('access.registerSub')}</p>
    <form class="acc-form" data-form="register" novalidate>
      <input type="text" name="website" class="acc-hp" tabindex="-1" autocomplete="off" aria-hidden="true" />
      ${field('name', t('access.name'), 'text', 'autocomplete="name" required maxlength="60"')}
      ${field('email', t('access.email'), 'email', 'autocomplete="email" inputmode="email" required maxlength="254"')}
      ${field('password', t('access.password'), 'password', 'autocomplete="new-password" required minlength="8" maxlength="128"')}
      <div class="acc-meter" aria-hidden="true"><span></span><span></span><span></span><span></span><em></em></div>
      ${field('password2', t('access.password2'), 'password', 'autocomplete="new-password" required maxlength="128"')}
      <label class="acc-check acc-check--wide"><input type="checkbox" name="consent" /><span class="acc-check__box">${icon('check')}</span><span>${consent}</span></label>
      <p class="acc-err" id="consent-err" role="alert"></p>
      <p class="acc-form-err" role="alert"></p>
      <button class="acc-btn" type="submit"><span>${t('access.registerBtn')}</span>${icon('arrowR')}</button>
      ${googleBtn()}
      <p class="acc-switch">${t('access.haveAccount')} <button type="button" class="acc-link" data-go="login">${t('access.toLogin')}</button></p>
    </form>`;
}

function viewForgot() {
  return html`
    <h2 class="acc-h">${t('access.forgotTitle')}</h2><p class="acc-sub">${t('access.forgotSub')}</p>
    <form class="acc-form" data-form="forgot" novalidate>
      ${field('email', t('access.email'), 'email', `autocomplete="email" inputmode="email" required maxlength="254" value="${pendingEmail.replace(/"/g, '')}"`)}
      <p class="acc-form-err" role="alert"></p>
      <button class="acc-btn" type="submit"><span>${t('access.sendLink')}</span>${icon('send')}</button>
      <p class="acc-switch"><button type="button" class="acc-link" data-go="resetCode">${t('access.haveCode')}</button></p>
      <p class="acc-switch"><button type="button" class="acc-link" data-go="login">${t('access.backToLogin')}</button></p>
    </form>`;
}

function viewReset() {
  return html`
    <h2 class="acc-h">${t('access.resetTitle')}</h2><p class="acc-sub">${t('access.resetSub')}</p>
    <form class="acc-form" data-form="reset" novalidate>
      ${field('password', t('settings.newPwd'), 'password', 'autocomplete="new-password" required minlength="8" maxlength="128"')}
      <div class="acc-meter" aria-hidden="true"><span></span><span></span><span></span><span></span><em></em></div>
      ${field('password2', t('access.password2'), 'password', 'autocomplete="new-password" required maxlength="128"')}
      <p class="acc-form-err" role="alert"></p>
      <button class="acc-btn" type="submit"><span>${t('access.resetBtn')}</span>${icon('check')}</button>
    </form>`;
}

/** Reset with the 6-digit code from the email — works in any browser / device. */
function viewResetCode() {
  return html`
    <h2 class="acc-h">${t('access.codeTitle')}</h2><p class="acc-sub">${t('access.codeSub')}</p>
    <form class="acc-form" data-form="resetCode" novalidate>
      ${field('email', t('access.email'), 'email', `autocomplete="email" inputmode="email" required maxlength="254" value="${pendingEmail.replace(/"/g, '')}"`)}
      ${field('code', t('access.code'), 'text', 'autocomplete="one-time-code" inputmode="numeric" required maxlength="10" pattern="[0-9 ]*"')}
      ${field('password', t('settings.newPwd'), 'password', 'autocomplete="new-password" required minlength="8" maxlength="128"')}
      <div class="acc-meter" aria-hidden="true"><span></span><span></span><span></span><span></span><em></em></div>
      ${field('password2', t('access.password2'), 'password', 'autocomplete="new-password" required maxlength="128"')}
      <p class="acc-form-err" role="alert"></p>
      <button class="acc-btn" type="submit"><span>${t('access.resetBtn')}</span>${icon('check')}</button>
      <p class="acc-switch"><button type="button" class="acc-link" data-go="forgot">${t('access.resendCode')}</button></p>
      <p class="acc-switch"><button type="button" class="acc-link" data-go="login">${t('access.backToLogin')}</button></p>
    </form>`;
}

function viewConfirm() {
  return html`
    <div class="acc-mail" aria-hidden="true"><span></span></div>
    <h2 class="acc-h">${t('access.confirmTitle')}</h2>
    <p class="acc-sub">${t('access.confirmSub', { email: pendingEmail })}</p>
    <p class="acc-form-err" role="alert"></p>
    <button class="acc-btn acc-btn--ghost" type="button" data-resend disabled><span>${t('access.resendIn', { s: 60 })}</span></button>
    <p class="acc-switch"><button type="button" class="acc-link" data-go="login">${t('access.backToLogin')}</button></p>`;
}

function viewSetup() {
  return html`<div class="acc-mail acc-mail--lock" aria-hidden="true"><span></span></div>
    <h2 class="acc-h">AF STUDIO</h2><p class="acc-sub">${t('access.notConfigured')}</p>`;
}

function viewEntering() {
  return html`<div class="acc-enter"><div class="acc-enter__ring"><span>AF</span></div><p>${t('access.entering')}</p></div>`;
}

const googleBtn = () => (googleOn ? html`
  <div class="acc-or"><span>${t('common.or')}</span></div>
  <button type="button" class="acc-btn acc-btn--ghost" data-google>${raw(icon('google'))}<span>${t('access.google')}</span></button>` : '');

// ---------------------------------------------------------------------
// Behaviour
// ---------------------------------------------------------------------
function bindEye(btn) {
  btn.addEventListener('click', () => {
    const input = $('#' + btn.dataset.for, root);
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    btn.innerHTML = String(icon(show ? 'eyeOff' : 'eye'));
    btn.setAttribute('aria-label', t(show ? 'access.hidePwd' : 'access.showPwd'));
    input.focus();
  });
}

function setErr(form, name, key, vars) {
  const input = $(`[name="${name}"]`, form);
  const p = $(`#${name}-err`, form);
  if (input) input.setAttribute('aria-invalid', key ? 'true' : 'false');
  if (p) p.textContent = key ? t(key, vars) : '';
  input?.closest('.acc-field')?.classList.toggle('is-invalid', !!key);
}
const formErr = (form, key, vars) => { const p = $('.acc-form-err', form); if (p) p.textContent = key ? t(key, vars) : ''; };

function strength(pw) {
  let s = 0;
  if (pw.length >= 8) s++; if (pw.length >= 12) s++;
  if (/[a-zа-я]/.test(pw) && /[A-ZА-Я]/.test(pw)) s++;
  if (/\d/.test(pw) && /[^\w\s]/.test(pw)) s++;
  return Math.min(4, Math.max(pw ? 1 : 0, s));
}
function bindMeter(form) {
  const m = $('.acc-meter', form); const pw = $('[name=password]', form);
  if (!m || !pw) return;
  pw.addEventListener('input', () => {
    const s = strength(pw.value);
    m.dataset.level = s;
    $('em', m).textContent = pw.value ? t('access.strength')[Math.max(0, s - 1)] : '';
  });
}

function bindForms(body) {
  const form = $('form', body);
  $('[data-google]', body)?.addEventListener('click', async (e) => {
    const b = e.currentTarget; setBusy(b, true);
    try { await signInWithGoogle(); } catch (err) { setBusy(b, false); formErr(form, authErrorKey(err)); }
  });
  if (mode === 'confirm') return bindResend(body);
  if (!form) return;
  bindMeter(form);
  $$('input', form).forEach((i) => i.addEventListener('input', () => { setErr(form, i.name, null); formErr(form, null); }));

  let busy = false; // double-submit protection
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return;
    const fd = Object.fromEntries(new FormData(form));
    const kind = form.dataset.form;
    if (!validate(form, kind, fd)) return;
    if (kind === 'register' && fd.website) return; // honeypot
    const btn = $('.acc-btn[type=submit]', form);
    busy = true; setBusy(btn, true);
    try {
      if (kind === 'login') {
        await signIn(fd.email, fd.password, !!fd.remember);
        return enter();
      }
      if (kind === 'register') {
        pendingEmail = fd.email.trim();
        const r = await signUp({ name: fd.name, email: fd.email, password: fd.password, lang: getLang() });
        if (r.needsConfirmation) { mode = 'confirm'; renderCard(); return; }
        return enter();
      }
      if (kind === 'forgot') {
        pendingEmail = fd.email.trim();
        await requestPasswordReset(fd.email);
        flash = { type: 'ok', text: t('access.forgotSentCode') };
        mode = 'resetCode'; renderCard(); return; // link from the email OR the code on this screen
      }
      if (kind === 'resetCode') {
        pendingEmail = fd.email.trim();
        await verifyRecoveryCode(fd.email, fd.code);
        await completePasswordReset(fd.password);
        flash = { type: 'ok', text: t('access.resetDone') };
        return enter();
      }
      if (kind === 'reset') {
        await completePasswordReset(fd.password);
        flash = { type: 'ok', text: t('access.resetDone') };
        return enter();
      }
    } catch (err) {
      const key = authErrorKey(err);
      if (kind === 'login' && key === 'errors.email_not_confirmed') { pendingEmail = fd.email.trim(); }
      formErr(form, key);
      shake($('.acc-card', root));
    } finally {
      busy = false; if (btn.isConnected) setBusy(btn, false);
    }
  });
}

function validate(form, kind, fd) {
  let ok = true;
  const bad = (name, key, vars) => { setErr(form, name, key, vars); ok = false; };
  if ('email' in fd) { if (!fd.email.trim()) bad('email', 'v.required'); else if (!EMAIL_RE.test(fd.email.trim())) bad('email', 'v.email'); }
  if (kind === 'login' && !fd.password) bad('password', 'v.required');
  if (kind === 'register') {
    const n = (fd.name || '').trim();
    if (n.length < 2 || n.length > 60) bad('name', 'v.name');
    if (!fd.consent) { const p = $('#consent-err', form); p.textContent = t('v.consent'); ok = false; } else $('#consent-err', form).textContent = '';
  }
  if (kind === 'resetCode') {
    const c = String(fd.code || '').replace(/\s+/g, '');
    if (!c) bad('code', 'v.required'); else if (!/^\d{6,10}$/.test(c)) bad('code', 'access.codeInvalid');
  }
  if (kind === 'register' || kind === 'reset' || kind === 'resetCode') {
    if (!fd.password) bad('password', 'v.required'); else if (fd.password.length < 8) bad('password', 'v.pwdMin');
    if (!fd.password2) bad('password2', 'v.required'); else if (fd.password !== fd.password2) bad('password2', 'v.pwdMatch');
  }
  if (!ok) { $('[aria-invalid=true]', form)?.focus(); shake($('.acc-card', root)); }
  return ok;
}

function bindResend(body) {
  const btn = $('[data-resend]', body);
  let left = 60;
  const tick = () => {
    left--;
    if (left <= 0) { clearInterval(resendTimer); btn.disabled = false; btn.innerHTML = String(html`<span>${t('access.resend')}</span>`); }
    else btn.innerHTML = String(html`<span>${t('access.resendIn', { s: left })}</span>`);
  };
  resendTimer = setInterval(tick, 1000);
  btn.addEventListener('click', async () => {
    setBusy(btn, true);
    try {
      await resendConfirmation(pendingEmail);
      flash = { type: 'ok', text: t('access.resent') }; renderCard();
    } catch (err) {
      setBusy(btn, false); $('.acc-form-err', body).textContent = t(authErrorKey(err));
    }
  });
}

async function enter() {
  mode = 'entering'; renderCard();
  await sleep(reducedMotion() ? 0 : 200);
  document.body.classList.remove('af-no-scroll');
  onEnterCb();
}

function shake(n) { if (!n || reducedMotion()) return; n.classList.remove('is-shake'); void n.offsetWidth; n.classList.add('is-shake'); }

function openLegal(kind) {
  modal({ title: t(kind === 'terms' ? 'legal.terms' : 'legal.privacy'), size: 'sm',
    body: html`<p class="af-muted">${t(kind === 'terms' ? 'access.termsText' : 'access.privacyText')}</p>`,
    actions: [{ label: t('common.close'), primary: true }] });
}

