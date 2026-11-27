// =====================================================================
// AF STUDIO Phase 3 — activity feed rows (server log ws_activity → readable lines).
// =====================================================================
import { t } from '../core/i18n.js';
import { html, fmtRelative, fmtDateTime } from '../core/ui.js';
import { groupByDate } from '../core/ai-chat-utils.js';
import { typeIcon } from './ws-ui.js';

const ACTIONS = ['created', 'uploaded', 'renamed', 'moved', 'edited', 'updated', 'trashed', 'restored', 'archived', 'unarchived', 'completed', 'status'];

/** Link of an activity row (entities that were trashed open the trash). */
function linkOf(a) {
  if (a.action === 'trashed') return '#/trash';
  switch (a.entity_type) {
    case 'project': return '#/projects/' + a.entity_id;
    case 'document': return '#/documents/' + a.entity_id;
    case 'task': return '#/tasks?open=' + a.entity_id;
    case 'file': return a.project_id ? `#/projects/${a.project_id}?tab=files&open=${a.entity_id}` : `#/files?scope=none&open=${a.entity_id}`;
    case 'folder': return a.project_id ? `#/projects/${a.project_id}?tab=documents&f=${a.entity_id}` : `#/documents?scope=none&f=${a.entity_id}`;
    default: return '#/overview';
  }
}
export function activityText(a) {
  const act = ACTIONS.includes(a.action) ? a.action : 'updated';
  const key = `w3.act.${act}.${['project', 'document', 'folder', 'file', 'task'].includes(a.entity_type) ? a.entity_type : 'document'}`;
  const extra = a.action === 'status' ? ` → ${t('w3.tk.st.' + (a.meta?.to || 'todo'))}` : '';
  return { verb: t(key), title: a.title || '—', extra };
}
/** Compact feed (Overview / project overview). projects: Map id → project for the «in project» hint. */
export function activityFeed(rows, { projects = null } = {}) {
  return html`${rows.map((a) => { const x = activityText(a); const p = projects && a.project_id && a.entity_type !== 'project' ? projects.get(a.project_id) : null; return html`<li>
    <span class="wxo-feed__dot"></span>
    <span class="wxo-feed__txt"><span>${x.verb} </span><a href="${linkOf(a)}">${x.title}</a><span>${x.extra}</span>${p ? html`<small class="ws-feed__in"> · ${p.title}</small>` : ''}</span>
    <time title="${fmtDateTime(a.created_at)}">${fmtRelative(a.created_at)}</time></li>`; })}`;
}
/** Full list grouped by day (project «Активность», Recent «Изменения»). */
export function activityGroups(rows, { projects = null } = {}) {
  const items = rows.map((a) => ({ ...a, updated_at: a.created_at }));
  return html`${groupByDate(items).map((g) => html`<section class="rc-group"><h3>${t('ax.when.' + g.key)}</h3>
    <div class="ws-list">${g.items.map((a) => { const x = activityText(a); const p = projects && a.project_id && a.entity_type !== 'project' ? projects.get(a.project_id) : null; return html`<a class="ws-row ws-row--act" href="${linkOf(a)}">
      <span class="ws-row__main"><span class="ws-row__ico">${typeIcon(a.entity_type)}</span><span class="ws-row__txt"><b>${x.title}</b><small>${x.verb}${x.extra}${p ? ' · ' + p.title : ''}</small></span></span>
      <time class="ws-row__meta" title="${fmtDateTime(a.created_at)}">${fmtRelative(a.created_at)}</time></a>`; })}</div></section>`)}`;
}
