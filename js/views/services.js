import { t, loc, locj } from '../core/i18n.js';
import { html, icon, modal, toast, errorState, $, setBusy } from '../core/ui.js';
import { getServices, getReviews, createThread } from '../core/api.js';
import { navigate } from '../core/router.js';
import { CONFIG } from '../config.js';
import { PROCESS } from '../data/process.js';

export async function render(el) {
  el.innerHTML = String(html`<div class="sv">
    <header class="af-page-head"><div><h2>${t('services.title')}</h2><p>${t('services.sub')}</p></div>
      <a class="af-btn" href="#/calculator">${icon('calc')}<span>${t('services.calc')}</span></a></header>
    <section class="af-section">
      <div class="sv-list" data-services><div class="af-skel af-skel-row"></div><div class="af-skel af-skel-row"></div></div>
    </section>
    <section class="af-section">
      <div class="af-section__head"><h3>${t('services.processTitle')}</h3></div>
      <ol class="sv-steps">${PROCESS.map((s, i) => html`<li>
        <span class="sv-steps__n">${i + 1}</span>
        <div><b>${locj(s.title)}</b><p>${locj(s.desc)}</p><small>${t('services.outcome')} ${locj(s.result)}</small></div></li>`)}</ol>
    </section>
    <section class="af-section" data-reviews hidden></section>
    <section class="af-section">
      <div class="af-section__head"><h3>${t('services.contactsTitle')}</h3><button type="button" class="af-btn af-btn--sm" data-write>${icon('messages')}<span>${t('services.writeUs')}</span></button></div>
      <dl class="props">
        <div><dt>Email</dt><dd><a href="mailto:${CONFIG.CONTACTS.email}">${CONFIG.CONTACTS.email}</a></dd></div>
        <div><dt>Telegram</dt><dd><a href="https://t.me/${CONFIG.CONTACTS.telegram}" target="_blank" rel="noopener">@${CONFIG.CONTACTS.telegram}</a></dd></div>
        <div><dt>${t('builder.contactPhone')}</dt><dd><a href="tel:${CONFIG.CONTACTS.phone.replace(/[^+\d]/g, '')}">${CONFIG.CONTACTS.phone}</a></dd></div>
        <div><dt>${t('services.locationLabel')}</dt><dd>${t('services.location')}</dd></div>
      </dl>
    </section></div>`);
  $('[data-write]', el).addEventListener('click', () => writeToStudio());

  try {
    const [services, reviews] = await Promise.all([getServices(), getReviews()]);
    if (!el.isConnected) return undefined;
    $('[data-services]', el).innerHTML = String(html`${services.map((s) => html`
      <article class="sv-item">
        <div class="sv-item__text"><h3>${loc(s, 'title')}</h3><p>${loc(s, 'desc')}</p>
          ${(s.features || []).length ? html`<ul class="sv-feats">${s.features.map((f) => html`<li>${locj(f)}</li>`)}</ul>` : ''}</div>
        <div class="sv-item__act">
          <a class="af-btn af-btn--sm af-btn--primary" href="#/builder?service=${s.id}">${t('services.discuss')}</a>
          <a class="af-btn af-btn--sm" href="#/calculator?category=${s.id}">${t('services.calc')}</a>
        </div>
      </article>`)}`);
    if (reviews.length) {
      const box = $('[data-reviews]', el); box.hidden = false;
      box.innerHTML = String(html`<div class="af-section__head"><h3>${t('services.reviewsTitle')}</h3></div>
        <div class="sv-reviews">${reviews.map((r) => html`<blockquote class="sv-review"><p>${loc(r, 'quote')}</p>
          <footer><b>${r.author}</b>${loc(r, 'role') ? html` · <span>${loc(r, 'role')}</span>` : ''}</footer></blockquote>`)}</div>`);
    }
  } catch (e) { console.error(e); $('[data-services]', el).innerHTML = String(errorState()); }
  return undefined;
}

export function writeToStudio(projectId = null, subject = '') {
  const body = document.createElement('div');
  body.innerHTML = String(html`
    <label class="af-field"><span>${t('messages.subject')}</span><input name="subject" maxlength="160" value="${subject}" required /></label>
    <label class="af-field"><span>${t('messages.firstMsg')}</span><textarea name="body" rows="5" maxlength="5000" required></textarea></label>`);
  return modal({
    title: t('messages.newThread'), body,
    actions: [{ label: t('common.cancel'), value: null }, {
      label: t('common.send'), primary: true,
      onClick: async (b, close, btn) => {
        const s = $('[name=subject]', b).value.trim(); const m = $('[name=body]', b).value.trim();
        if (!s || !m) { toast(t('v.required'), 'err'); return false; }
        setBusy(btn, true);
        try { const th = await createThread(s, m, projectId); close(th); navigate('/messages/' + th.id); }
        catch (e) { setBusy(btn, false); toast(t(String(e.message).includes('rate_limited') ? 'errors.rate_limited' : 'errors.generic'), 'err'); }
        return false;
      },
    }],
  });
}
