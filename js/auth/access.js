// AF ACCESS 2B — sign-in, registration, password recovery and email confirmation on the public website.
// The website itself (pages, menus, theme) lives in js/site/site.js; this module renders the auth card
// into the /login and /signup pages and talks to the existing Supabase Auth (core/auth.js). Nothing is faked:
// the platform stays behind server-verified sessions.
import { t, getLang } from '../core/i18n.js';
import { html, raw, $, $$, icon, modal, setBusy, reducedMotion, sleep } from '../core/ui.js';
import { CONFIG, isConfigured } from '../config.js';
import { mountSite, unmountSite, C as siteCopy } from '../site/site.js';
import { hashPath, isSitePath, authLanding, AUTH_PATHS } from '../site/paths.js';
import {
  signIn, signUp, resendConfirmation, requestPasswordReset, completePasswordReset, verifyRecoveryCode, signInWithGoogle, authErrorKey,
} from '../core/auth.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
let root = null; let mode = 'login'; let pendingEmail = '';
let resendTimer = null; let onEnterCb = () => {}; let flash = null;
let googleOn = CONFIG.FEATURES.googleOAuth === true;
let googleChecked = false;
const SEEN_KEY = 'af.site.seen'; // 2C: the first ever visit always starts on the start page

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

/**
 * Show the public website. Signed-out visitors who came for the platform (a protected link,
 * an email link, a recovery or a message) land on /login; everybody else sees the page they opened.
 */
export function mountAccess(el, { initialMode = 'login', message = null, onEnter, signedIn = false, signedOut = false } = {}) {
  if (root) unmountAccess();
  root = el; onEnterCb = onEnter || onEnterCb;
  mode = !isConfigured() ? 'setup' : initialMode;
  flash = message;
  // 3.0: "Switch / add account" from the account menu → friendly hint + prefilled email
  const sw = sessionStorage.getItem('af.switch');
  if (sw) { sessionStorage.removeItem('af.switch'); if (!flash && mode === 'login') flash = { type: 'info', text: t('acct.switchFlash') }; }
  // 2C: the start page is the default. The sign-in page opens by itself only for a reason
  // (email link, recovery, account switch, a protected workspace link opened right now).
  const p = hashPath(location.hash);
  let firstVisit = false;
  try { firstVisit = !localStorage.getItem(SEEN_KEY); localStorage.setItem(SEEN_KEY, '1'); } catch (_) { /* private mode */ }
  const landing = authLanding({
    path: p, signedIn, signedOut, firstVisit,
    forced: mode !== 'login' || !!flash || !!sw,
    deepLink: p !== '' && !isSitePath(p),
  });
  if (landing === 'auth' && !AUTH_PATHS.includes(p)) history.replaceState(null, '', mode === 'register' ? '#/signup' : '#/login');
  else if (landing === 'home') history.replaceState(null, '', '#/');
  document.body.classList.add('af-access-on');
  root.innerHTML = '<div class="acc" data-mode="login"></div>';
  mountSite(root.firstElementChild, { signedIn, onAuthView, onLeaveAuth });
  detectGoogle();
}

export function unmountAccess() {
  clearInterval(resendTimer);
  unmountSite();
  if (root) root.innerHTML = '';
  root = null;
  document.body.classList.remove('af-access-on', 'af-no-scroll');
}

/** A workspace link was opened without a session: show the sign-in page (the return route is already stored). */
export function requireLogin() {
  if (!['login', 'register'].includes(mode)) mode = 'login';
  history.replaceState(null, '', '#/login');
}

// The website tells us when an auth page is shown / left.
function onAuthView(kind) {
  if (kind === 'signup' && mode === 'login') mode = 'register';
  if (kind === 'login' && mode === 'register') mode = 'login';
  renderCard();
}
function onLeaveAuth() {
  clearInterval(resendTimer);
  if (!['login', 'register', 'setup'].includes(mode)) mode = 'login';
  flash = null;
}
/** Switch between the two auth pages (keeps the address in sync with the form). */
function goAuth(m) {
  mode = m;
  const p = hashPath(location.hash);
  if (m === 'register' && p !== '/signup') { location.hash = '#/signup'; return; }
  if (m === 'login' && p === '/signup') { location.hash = '#/login'; return; }
  renderCard();
}

// ---------------------------------------------------------------------
// Card views
// ---------------------------------------------------------------------
function renderCard() {
  const body = root && $('.acc-card__body', root);
  if (!body) return; // not on an auth page
  $('.acc', root).dataset.mode = mode;
  const note = $('[data-secure-note]', root); if (note) note.textContent = t('access.secureNote');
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
  $$('[data-tab]', body).forEach((b) => b.addEventListener('click', () => { if (b.dataset.tab !== mode) goAuth(b.dataset.tab); }));
  $$('[data-go]', body).forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); goAuth(b.dataset.go); }));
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

/** Short terms / privacy summary (the same text as the website pages) without leaving the form. */
function openLegal(kind) {
  const p = siteCopy().company[kind === 'terms' ? 'terms' : 'privacy'];
  modal({ title: t(kind === 'terms' ? 'legal.terms' : 'legal.privacy'), size: 'sm',
    body: html`<p class="af-muted">${p.lead}</p><dl class="props">${p.sections.map(([k, v]) => html`<div><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>`,
    actions: [{ label: t('common.close'), primary: true }] });
}
