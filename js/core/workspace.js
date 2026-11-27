// AF STUDIO 3.3 — pure helpers of the «Рабочее пространство» page (no DOM, no network; unit-tested).
export const isActive = (p) => !['new', 'done'].includes(p.status);
export function firstName(profile, email) {
  const n = String(profile?.full_name || '').trim();
  return n ? n.split(/\s+/)[0] : String(email || '').split('@')[0];
}
/** Greeting key by local hour. */
export const greetingKey = (h) => (h < 5 ? 'ws.night' : h < 12 ? 'ws.morning' : h < 18 ? 'ws.day' : 'ws.evening');
/** Most recently changed first. */
export const byUpdated = (list) => [...(list || [])].sort((a, b) => new Date(b.updated_at || b.created_at) - new Date(a.updated_at || a.created_at));
/** Notification types that ask the user to do something. */
export const ATTENTION_TYPES = ['review_request', 'message', 'comment', 'review_decision', 'project_created', 'project_status'];
export const needsAttention = (notifications = []) => notifications.filter((n) => !n.read_at && ATTENTION_TYPES.includes(n.type));
/** Merge notifications, threads and files into one activity feed. */
export function buildActivity({ notifications = [], threads = [], files = [] }, limit = 6) {
  const items = [];
  const threadIdsInNotifs = new Set(notifications.map((n) => n.payload?.thread_id).filter(Boolean));
  notifications.forEach((n) => items.push({ kind: 'notif', at: n.created_at, n }));
  threads.filter((th) => !threadIdsInNotifs.has(th.id)).forEach((th) => items.push({ kind: 'thread', at: th.last_message_at, th }));
  files.forEach((f) => items.push({ kind: 'file', at: f.created_at, f }));
  return items.filter((i) => i.at).sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, limit);
}

