// AF STUDIO 3.3 — search / command palette (Ctrl+K or ⌘K, or the search field in the top bar).
// Searches pages, the user's projects, files, conversations and AF AI chats. Data is loaded on open
// through the existing RLS-protected queries; nothing is cached between users.
import { t } from '../core/i18n.js';
import { html, icon, fmtRelative, projectNo, $, $$ } from '../core/ui.js';
import { supabase } from '../lib/supabase.js';
import { auth } from '../core/auth.js';
import { navigate } from '../core/router.js';
import { listProjects, listFiles, listThreads } from '../core/api.js';
import { rankItems } from '../core/search-utils.js';

export { rankItems };

let open = null;

async function loadData() {
  const settle = (p) => p.then((v) => v, () => []);
  const [projects, files, threads, chats] = await Promise.all([
    settle(listProjects()), settle(listFiles()), settle(listThreads()),
    settle(supabase.from('ai_conversations').select('id,title,updated_at').eq('user_id', auth.user.id).order('updated_at', { ascending: false }).limit(60).then((r) => r.data || [])),
  ]);
  return [
    ...projects.map((p) => ({ type: 'project', icon: 'projects', title: p.title, sub: `${projectNo(p.number)} · ${t('status.' + p.status)}`, at: p.updated_at, go: () => navigate('/projects/' + p.id) })),
    ...files.map((f) => ({ type: 'file', icon: 'files', title: f.name, sub: t('files.kinds.' + f.kind), at: f.created_at, go: () => navigate('/files') })),
    ...threads.map((th) => ({ type: 'thread', icon: 'messages', title: th.subject, sub: t('nav.messages'), at: th.last_message_at, go: () => navigate('/messages/' + th.id) })),
    ...chats.map((c) => ({ type: 'chat', icon: 'ai', title: c.title, sub: 'AF AI', at: c.updated_at, go: () => navigate('/ai/' + c.id) })),
  ];
}

/** @param {Array<{path:string,key:string,icon:string}>} pages navigation items of the shell */
export function openPalette(pages = [], { onSettings } = {}) {
  if (open) { $('input', open)?.focus(); return; }
  const last = document.activeElement;
  const pageItems = [
    ...pages.map((p) => ({ type: 'page', icon: p.icon, title: t('nav.' + p.key), sub: t('cp.page'), go: () => navigate(p.path) })),
    ...(onSettings ? [{ type: 'page', icon: 'settings', title: t('nav.settings'), sub: t('cp.page'), go: onSettings }] : []),
  ];
  let data = []; let loading = true; let sel = 0; let shown = [];
  const wrap = document.createElement('div');
  wrap.className = 'cp'; wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-modal', 'true'); wrap.setAttribute('aria-label', t('cp.title'));
  wrap.innerHTML = String(html`<div class="cp-backdrop" data-close></div>
    <div class="cp-panel">
      <label class="cp-search">${icon('search')}<input type="search" placeholder="${t('cp.placeholder')}" aria-label="${t('cp.placeholder')}" autocomplete="off" spellcheck="false" aria-controls="cp-list" /><kbd>Esc</kbd></label>
      <div class="cp-list" id="cp-list" role="listbox"></div>
    </div>`);
  const input = $('input', wrap); const list = $('.cp-list', wrap);

  const groups = [['page', 'cp.pages'], ['project', 'nav.projects'], ['file', 'nav.files'], ['thread', 'nav.messages'], ['chat', 'AF AI']];
  function paint() {
    const q = input.value;
    const pool = q.trim() ? [...pageItems, ...data] : [...pageItems.slice(0, 6), ...data.filter((d) => d.type === 'project').slice(0, 5)];
    shown = rankItems(pool, q, 24);
    sel = Math.min(sel, Math.max(0, shown.length - 1));
    if (!shown.length) {
      list.innerHTML = String(html`<p class="cp-empty">${loading ? t('common.loading') : t('cp.nothing')}</p>`);
      return;
    }
    let i = 0;
    list.innerHTML = String(html`${groups.map(([type, label]) => {
      const rows = shown.filter((s) => s.type === type);
      if (!rows.length) return '';
      return html`<div class="cp-group"><p>${label.includes('.') ? t(label) : label}</p>${rows.map((r) => {
        const idx = shown.indexOf(r); i++;
        return html`<button type="button" role="option" class="cp-item ${idx === sel ? 'is-on' : ''}" data-i="${idx}" aria-selected="${idx === sel}">${icon(r.icon)}<span><b>${r.title}</b><small>${r.sub}</small></span>${r.at ? html`<time>${fmtRelative(r.at)}</time>` : ''}</button>`;
      })}</div>`;
    })}${loading ? html`<p class="cp-empty">${t('common.loading')}</p>` : ''}`);
    $$('[data-i]', list).forEach((b) => {
      b.addEventListener('click', () => choose(+b.dataset.i));
      b.addEventListener('mousemove', () => { if (sel !== +b.dataset.i) { sel = +b.dataset.i; mark(); } });
    });
  }
  const mark = () => $$('[data-i]', list).forEach((b) => { const on = +b.dataset.i === sel; b.classList.toggle('is-on', on); b.setAttribute('aria-selected', String(on)); if (on) b.scrollIntoView({ block: 'nearest' }); });
  function choose(i) { const it = shown[i]; if (!it) return; close(); it.go(); }
  function close() {
    if (!open) return; open = null;
    document.removeEventListener('keydown', onKey, true);
    wrap.remove(); document.body.classList.remove('af-no-scroll'); last?.focus?.();
  }
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (input.value) { input.value = ''; paint(); } else close(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(shown.length - 1, sel + 1); mark(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); mark(); }
    else if (e.key === 'Enter' && document.activeElement === input) { e.preventDefault(); choose(sel); }
    else if (e.key === 'Tab') { e.preventDefault(); input.focus(); }
  };
  input.addEventListener('input', () => { sel = 0; paint(); });
  $$('[data-close]', wrap).forEach((b) => b.addEventListener('click', close));
  document.addEventListener('keydown', onKey, true);
  document.body.appendChild(wrap); document.body.classList.add('af-no-scroll');
  open = wrap; paint(); input.focus();
  loadData().then((d) => { data = d; }).finally(() => { loading = false; if (open === wrap) paint(); });
  return { close };
}
