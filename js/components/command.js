// AF STUDIO — search / command palette (Ctrl+K or ⌘K, or the search field in the top bar).
// Phase 3: one search over the workspace — projects, documents (titles and text), folders, files, tasks —
// plus pages, studio orders, messages and AF AI chats. Type filters, grouped results, highlighted matches.
// Titles are loaded on open through RLS-protected queries (instant filtering); document text is searched
// on the server (ws_search, SECURITY INVOKER → the same RLS rules). Nothing is cached between users.
import { t } from '../core/i18n.js';
import { html, raw, icon, fmtRelative, projectNo, $, $$ } from '../core/ui.js';
import { supabase } from '../lib/supabase.js';
import { auth } from '../core/auth.js';
import { navigate } from '../core/router.js';
import { listProjects, listFiles, listThreads } from '../core/api.js';
import { rankItems } from '../core/search-utils.js';
import * as WS from '../core/ws-api.js';
import { highlight } from '../core/ws-model.js';
import { wxIcon } from '../core/wx-icons.js';

export { rankItems };

let open = null;
const ico = (n) => (String(n).startsWith('wx:') ? wxIcon(n.slice(3)) : icon(n));
const FILTERS = ['all', 'project', 'document', 'folder', 'file', 'task'];
const GROUPS = [['page', 'cp.pages'], ['project', 'w3.typesPl.project'], ['document', 'w3.typesPl.document'], ['folder', 'w3.typesPl.folder'], ['file', 'w3.typesPl.file'], ['task', 'w3.typesPl.task'],
  ['order', 'w3.pr.orders'], ['ofile', 'w3.fl.orderFiles'], ['thread', 'nav.messages'], ['chat', 'AF AI']];

function wsItem(type, r, pmap) {
  const p = r.project_id && type !== 'project' ? pmap.get(r.project_id) : null;
  const sub = [p?.title || (type !== 'project' ? t('w3.c.noProject') : ''), type === 'task' ? t('w3.tk.st.' + r.status) : '', type === 'file' ? String(r.ext || '').toUpperCase() : ''].filter(Boolean).join(' · ');
  const go = {
    project: () => navigate('/projects/' + r.id),
    document: () => navigate('/documents/' + r.id),
    folder: () => navigate(r.project_id ? `/projects/${r.project_id}?tab=documents&f=${r.id}` : `/documents?scope=none&f=${r.id}`),
    file: () => navigate(r.project_id ? `/projects/${r.project_id}?tab=files&open=${r.id}` : `/files?scope=none&open=${r.id}`),
    task: () => navigate('/tasks?open=' + r.id),
  }[type];
  const icons = { project: 'projects', document: 'wx:doc', folder: 'files', file: 'files', task: 'wx:tasks' };
  return { type, id: r.id, icon: icons[type], title: (type === 'file' || type === 'folder' ? r.name : r.title) || t('w3.c.untitled'), sub, at: r.updated_at || r.created_at, go };
}

async function loadData() {
  const settle = (p) => p.then((v) => v, () => []);
  const [projects, folders, docs, files, tasks, orders, ofiles, threads, chats] = await Promise.all([
    settle(WS.listProjects()), settle(WS.listFolders()), settle(WS.listDocuments({ limit: 1500 })), settle(WS.listFiles({ limit: 1500 })), settle(WS.listTasks({ limit: 1500 })),
    settle(listProjects()), settle(listFiles()), settle(listThreads()),
    settle(supabase.from('ai_conversations').select('id,title,updated_at').eq('user_id', auth.user.id).order('updated_at', { ascending: false }).limit(60).then((r) => r.data || [])),
  ]);
  const pmap = new Map(projects.map((p) => [p.id, p]));
  const live = (x) => !x.project_id || pmap.has(x.project_id);
  return {
    pmap,
    items: [
      ...projects.map((p) => wsItem('project', p, pmap)),
      ...docs.filter(live).map((d) => wsItem('document', d, pmap)),
      ...folders.filter(live).map((f) => wsItem('folder', f, pmap)),
      ...files.filter(live).map((f) => wsItem('file', f, pmap)),
      ...tasks.filter(live).map((x) => wsItem('task', x, pmap)),
      ...orders.map((p) => ({ type: 'order', icon: 'portfolio', title: p.title, sub: `${projectNo(p.number)} · ${t('status.' + p.status)}`, at: p.updated_at, go: () => navigate('/projects/' + p.id) })),
      ...ofiles.map((f) => ({ type: 'ofile', icon: 'files', title: f.name, sub: t('files.kinds.' + f.kind), at: f.created_at, go: () => navigate(f.project_id ? `/projects/${f.project_id}?tab=files` : '/orders/files') })),
      ...threads.map((th) => ({ type: 'thread', icon: 'messages', title: th.subject, sub: t('nav.messages'), at: th.last_message_at, go: () => navigate('/messages/' + th.id) })),
      ...chats.map((c) => ({ type: 'chat', icon: 'ai', title: c.title, sub: 'AF AI', at: c.updated_at, go: () => navigate('/ai/' + c.id) })),
    ],
  };
}

/** @param {Array<{path:string,key:string,icon:string}>} pages navigation items of the shell */
export function openPalette(pages = [], { onSettings } = {}) {
  if (open) { $('input', open)?.focus(); return; }
  const last = document.activeElement;
  const pageItems = [
    ...pages.map((p) => ({ type: 'page', icon: p.icon, title: t('nav.' + p.key), sub: t('cp.page'), go: () => navigate(p.path) })),
    ...(onSettings ? [{ type: 'page', icon: 'settings', title: t('nav.settings'), sub: t('cp.page'), go: onSettings }] : []),
  ];
  let data = []; let pmap = new Map(); let loading = true; let sel = 0; let shown = []; let filter = 'all';
  let remote = []; let remoteQ = ''; let remoteTimer = 0; let remoteBusy = false;
  const wrap = document.createElement('div');
  wrap.className = 'cp'; wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-modal', 'true'); wrap.setAttribute('aria-label', t('cp.title'));
  wrap.innerHTML = String(html`<div class="cp-backdrop" data-close></div>
    <div class="cp-panel">
      <label class="cp-search">${icon('search')}<input type="search" placeholder="${t('w3.sr.placeholder')}" aria-label="${t('w3.sr.placeholder')}" autocomplete="off" spellcheck="false" aria-controls="cp-list" /><kbd>Esc</kbd></label>
      <div class="cp-filters" role="tablist" aria-label="${t('w3.sr.filter')}">${FILTERS.map((f) => html`<button type="button" role="tab" class="af-chip ${f === 'all' ? 'is-on' : ''}" data-f="${f}" aria-selected="${f === 'all'}">${t(f === 'all' ? 'w3.sr.all' : 'w3.typesPl.' + f)}</button>`)}</div>
      <div class="cp-list" id="cp-list" role="listbox"></div>
      <footer class="cp-foot"><span><kbd>↑</kbd><kbd>↓</kbd> ${t('w3.sr.nav')}</span><span><kbd>Enter</kbd> ${t('w3.sr.open')}</span><span><kbd>Tab</kbd> ${t('w3.sr.filterKey')}</span></footer>
    </div>`);
  const input = $('input', wrap); const list = $('.cp-list', wrap);

  /** document text matches from the server (content search) */
  function searchRemote(q) {
    clearTimeout(remoteTimer);
    if (q.trim().length < 3) { remote = []; remoteQ = ''; return; }
    remoteTimer = setTimeout(async () => {
      remoteBusy = true; paint();
      try {
        const rows = await WS.search(q, filter === 'all' ? null : [filter], 40);
        if (input.value !== q) return;
        remoteQ = q;
        remote = rows.filter((r) => r.entity_type === 'document' && r.snippet).map((r) => ({ ...wsItem('document', { id: r.id, title: r.title, project_id: r.project_id, updated_at: r.updated_at }, pmap), snippet: r.snippet, remote: true }));
      } catch (_) { remote = []; }
      remoteBusy = false; if (open === wrap) paint();
    }, 220);
  }

  function paint() {
    const q = input.value;
    const pool = filter === 'all' ? [...pageItems, ...data] : data.filter((d) => d.type === filter);
    let res = q.trim() ? rankItems(pool, q, 40) : (filter === 'all'
      ? [...pageItems.slice(0, 5), ...data.filter((d) => d.type === 'project').slice(0, 5), ...data.filter((d) => d.type === 'document').slice(0, 5)]
      : pool.slice(0, 30));
    // documents found by their text (not already found by title)
    if (q.trim() && remoteQ === q && (filter === 'all' || filter === 'document')) {
      const ids = new Set(res.filter((r) => r.type === 'document').map((r) => r.id));
      res = [...res, ...remote.filter((r) => !ids.has(r.id)).slice(0, 10)];
    }
    shown = res;
    sel = Math.min(sel, Math.max(0, shown.length - 1));
    if (!shown.length) {
      list.innerHTML = String(html`<p class="cp-empty">${loading || remoteBusy ? t('common.loading') : t('cp.nothing')}</p>`);
      return;
    }
    list.innerHTML = String(html`${GROUPS.map(([type, label]) => {
      const rows = shown.filter((s) => s.type === type);
      if (!rows.length) return '';
      return html`<div class="cp-group"><p>${label.includes('.') ? t(label) : label}</p>${rows.map((r) => {
        const idx = shown.indexOf(r);
        return html`<button type="button" role="option" class="cp-item ${idx === sel ? 'is-on' : ''}" data-i="${idx}" aria-selected="${idx === sel}">${ico(r.icon)}<span><b>${raw(highlight(r.title, q))}</b><small>${r.snippet ? raw(highlight('…' + r.snippet.replace(/\s+/g, ' ').trim() + '…', q)) : raw(highlight(r.sub, q))}</small></span>${r.at ? html`<time>${fmtRelative(r.at)}</time>` : ''}</button>`;
      })}</div>`;
    })}${loading || remoteBusy ? html`<p class="cp-empty">${t('common.loading')}</p>` : ''}`);
    $$('[data-i]', list).forEach((b) => {
      b.addEventListener('click', () => choose(+b.dataset.i));
      b.addEventListener('mousemove', () => { if (sel !== +b.dataset.i) { sel = +b.dataset.i; mark(); } });
    });
  }
  const mark = () => $$('[data-i]', list).forEach((b) => { const on = +b.dataset.i === sel; b.classList.toggle('is-on', on); b.setAttribute('aria-selected', String(on)); if (on) b.scrollIntoView({ block: 'nearest' }); });
  function choose(i) { const it = shown[i]; if (!it) return; close(); it.go(); }
  function setFilter(f) {
    filter = f; sel = 0;
    $$('[data-f]', wrap).forEach((b) => { const on = b.dataset.f === f; b.classList.toggle('is-on', on); b.setAttribute('aria-selected', String(on)); });
    remoteQ = ''; searchRemote(input.value); paint(); input.focus();
  }
  function close() {
    if (!open) return; open = null; clearTimeout(remoteTimer);
    document.removeEventListener('keydown', onKey, true);
    wrap.remove(); document.body.classList.remove('af-no-scroll'); last?.focus?.();
  }
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (input.value) { input.value = ''; remote = []; paint(); } else close(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(shown.length - 1, sel + 1); mark(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); mark(); }
    else if (e.key === 'Enter' && document.activeElement === input) { e.preventDefault(); choose(sel); }
    else if (e.key === 'Tab') { e.preventDefault(); const i = FILTERS.indexOf(filter); setFilter(FILTERS[(i + (e.shiftKey ? FILTERS.length - 1 : 1)) % FILTERS.length]); }
  };
  input.addEventListener('input', () => { sel = 0; searchRemote(input.value); paint(); });
  $$('[data-f]', wrap).forEach((b) => b.addEventListener('click', () => setFilter(b.dataset.f)));
  $$('[data-close]', wrap).forEach((b) => b.addEventListener('click', close));
  document.addEventListener('keydown', onKey, true);
  document.body.appendChild(wrap); document.body.classList.add('af-no-scroll');
  open = wrap; paint(); input.focus();
  loadData().then((d) => { data = d.items; pmap = d.pmap; }).finally(() => { loading = false; if (open === wrap) paint(); });
  return { close };
}
