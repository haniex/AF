// AF STUDIO 3.3 — Недавние (#/recent): everything the user changed or received lately, in one list.
import { t } from '../core/i18n.js';
import { html, icon, fmtRelative, fmtDateTime, emptyState, $ } from '../core/ui.js';
import { supabase } from '../lib/supabase.js';
import { auth } from '../core/auth.js';
import { listProjects, listFiles, listThreads } from '../core/api.js';
import { groupByDate } from '../core/ai-chat-utils.js';

import { mergeRecent } from '../core/search-utils.js';

export { mergeRecent };

const KIND = { project: ['projects', 'nav.projects'], file: ['files', 'nav.files'], thread: ['messages', 'nav.messages'], chat: ['ai', 'nav.ai'], board: ['mood', 'nav.moodboard'] };

export async function render(el) {
  el.innerHTML = String(html`
    <header class="af-page-head"><div><h2>${t('nav.recent')}</h2><p>${t('rc.sub')}</p></div></header>
    <div data-list><div class="af-skel af-skel-row"></div><div class="af-skel af-skel-row"></div><div class="af-skel af-skel-row"></div></div>`);
  const settle = (p) => p.then((v) => v, () => null);
  const [projects, files, threads, chats, boards] = await Promise.all([
    settle(listProjects()), settle(listFiles()), settle(listThreads()),
    settle(supabase.from('ai_conversations').select('id,title,updated_at').eq('user_id', auth.user.id).order('updated_at', { ascending: false }).limit(30).then((r) => { if (r.error) throw r.error; return r.data; })),
    settle(supabase.from('moodboards').select('id,title,updated_at').eq('user_id', auth.user.id).order('updated_at', { ascending: false }).limit(30).then((r) => { if (r.error) throw r.error; return r.data; })),
  ]);
  if (!el.isConnected) return;
  const failed = [projects, files, threads, chats, boards].some((x) => x === null);
  const rows = mergeRecent({ projects: projects || [], files: files || [], threads: threads || [], chats: chats || [], boards: boards || [] });
  const box = $('[data-list]', el);
  if (!rows.length) { box.innerHTML = String(emptyState(failed ? t('ws.loadError') : t('rc.empty'), failed ? '' : t('rc.emptySub'))); return; }
  box.innerHTML = String(html`${failed ? html`<p class="ws-note">${t('rc.partial')}</p>` : ''}${groupByDate(rows).map((g) => html`
    <section class="rc-group"><h3>${t('ax.when.' + g.key)}</h3>
      <div class="ov-list">${g.items.map((r) => html`<a href="${r.href}">
        ${icon(KIND[r.kind][0])}<span class="ov-list__main"><b>${r.title}</b><small>${t(KIND[r.kind][1])}${r.sub ? ' · ' + r.sub : ''}</small></span>
        ${r.status ? html`<span class="af-pill af-pill--${r.status}">${t('status.' + r.status)}</span>` : ''}
        <time class="rc-time" title="${fmtDateTime(r.at)}">${fmtRelative(r.at)}</time></a>`)}</div>
    </section>`)}`);
}
