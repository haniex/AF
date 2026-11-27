// =====================================================================
// AF STUDIO 2A — Студия (#/studio): creative tools of the platform in one place.
// Every entry opens an existing, working section; counters come from live data.
// =====================================================================
import { t } from '../core/i18n.js';
import { html, icon, $ } from '../core/ui.js';
import { auth } from '../core/auth.js';
import { supabase } from '../lib/supabase.js';
import { getFavorites, getPortfolio, getDraft } from '../core/api.js';
import { runCreate } from '../app/shell.js';

const GROUPS = [
  { id: 'create', items: [
    { path: '/orders', icon: 'portfolio', key: 'orders', count: 'orders' },
    { path: '/builder', icon: 'builder', key: 'builder' },
    { path: '/calculator', icon: 'calc', key: 'calculator' },
    { path: '/moodboard', icon: 'mood', key: 'moodboard', count: 'boards' },
  ] },
  { id: 'look', items: [
    { path: '/portfolio', icon: 'portfolio', key: 'portfolio', count: 'works' },
    { path: '/favorites', icon: 'heart', key: 'favorites', count: 'favs' },
    { path: '/services', icon: 'services', key: 'services' },
  ] },
  { id: 'three', items: [
    { path: '/lab', icon: 'lab', key: 'lab' },
  ] },
];

export async function render(el) {
  el.innerHTML = String(html`
    <header class="af-page-head wx-page-head"><div><h2>${t('nav.studio')}</h2><p>${t('wx.studio.sub')}</p></div>
      <div class="af-row"><button type="button" class="wx-btn" data-ai-create>${icon('ai')}<span>${t('wx.studio.ai')}</span></button>
        <a class="wx-btn wx-btn--primary" href="#/builder">${icon('plus')}<span>${t('w3.studio.newRequest')}</span></a></div></header>
    <div class="wx-studio">${GROUPS.map((g) => html`<section class="wx-studio__group" aria-labelledby="st-${g.id}">
      <h3 class="wxo-label" id="st-${g.id}">${t('wx.studio.g.' + g.id)}</h3>
      <div class="wx-studio__list">${g.items.map((it) => html`<a class="wx-tool" href="#${it.path}">
        <span class="wx-tool__ico">${icon(it.icon)}</span>
        <span class="wx-tool__txt"><b>${t('nav.' + it.key)}</b><small>${t('wx.studio.d.' + it.key)}</small></span>
        ${it.count ? html`<em class="wxo-count" data-count="${it.count}" hidden></em>` : ''}${icon('arrowR')}</a>`)}</div>
    </section>`)}</div>
    <p class="wxo-note" data-draft hidden></p>`);
  $('[data-ai-create]', el).addEventListener('click', () => runCreate('aidoc'));

  const setCount = (k, n) => { const b = el.querySelector(`[data-count="${k}"]`); if (b && n) { b.hidden = false; b.textContent = String(n); } };
  const [boards, works, favs, draft, orders] = await Promise.allSettled([
    supabase.from('moodboards').select('id', { count: 'exact', head: true }).eq('user_id', auth.user.id).then((r) => { if (r.error) throw r.error; return r.count; }),
    getPortfolio(), getFavorites(), getDraft(),
    supabase.from('projects').select('id', { count: 'exact', head: true }).eq('client_id', auth.user.id).then((r) => { if (r.error) throw r.error; return r.count; }),
  ]);
  if (!el.isConnected) return undefined;
  if (boards.status === 'fulfilled') setCount('boards', boards.value);
  if (orders.status === 'fulfilled') setCount('orders', orders.value);
  if (works.status === 'fulfilled') setCount('works', works.value.length);
  if (favs.status === 'fulfilled') setCount('favs', favs.value.size);
  if (draft.status === 'fulfilled' && draft.value && Object.keys(draft.value).length) {
    const p = $('[data-draft]', el); p.hidden = false;
    p.innerHTML = String(html`${icon('builder')}<span>${t('wx.tasks.draftText')}</span> <a class="af-link" href="#/builder">${t('wx.studio.continueDraft')} →</a>`);
  }
  return undefined;
}
