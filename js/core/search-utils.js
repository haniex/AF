// AF STUDIO 3.3 — pure helpers for search and «Недавние» (no DOM, no network; unit-tested).
import { projectNo } from './ui.js';

const norm = (s) => String(s || '').toLowerCase().replace(/ё/g, 'е').trim();
/** Filter + rank items by query (title match first, then subtitle). Unit-tested. */
export function rankItems(items, q, limit = 8) {
  const n = norm(q);
  if (!n) return items.slice(0, limit);
  const words = n.split(/\s+/).filter(Boolean);
  return items
    .map((it) => {
      const title = norm(it.title); const sub = norm(it.sub);
      if (!words.every((w) => title.includes(w) || sub.includes(w))) return null;
      const score = (title.startsWith(n) ? 3 : 0) + (title.includes(n) ? 2 : 0) + words.filter((w) => title.includes(w)).length;
      return { it, score };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.it);
}

/** Pure: unify rows from several sources into one list sorted by date. Unit-tested. */
export function mergeRecent({ projects = [], files = [], threads = [], chats = [], boards = [] }, limit = 60) {
  const rows = [
    ...projects.map((p) => ({ kind: 'project', id: p.id, title: p.title, sub: projectNo(p.number), status: p.status, at: p.updated_at || p.created_at, href: '#/projects/' + p.id })),
    ...files.map((f) => ({ kind: 'file', id: f.id, title: f.name, at: f.created_at, href: f.project_id ? '#/projects/' + f.project_id + '?tab=files' : '#/files' })),
    ...threads.map((th) => ({ kind: 'thread', id: th.id, title: th.subject, at: th.last_message_at || th.created_at, href: '#/messages/' + th.id })),
    ...chats.map((c) => ({ kind: 'chat', id: c.id, title: c.title, at: c.updated_at, href: '#/ai/' + c.id })),
    ...boards.map((b) => ({ kind: 'board', id: b.id, title: b.title, at: b.updated_at, href: '#/moodboard/' + b.id })),
  ];
  return rows.filter((r) => r.at).sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, limit).map((r) => ({ ...r, updated_at: r.at }));
}
