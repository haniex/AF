// AF STUDIO — pure helpers of the «Рабочее пространство» page (no DOM, no network; unit-tested).
// Phase 1A: role-aware attention list, stale-notification detection, sender-aware activity.

export const isActive = (p) => !['new', 'done'].includes(p.status);
export function firstName(profile, email) {
  const n = String(profile?.full_name || '').trim();
  return n ? n.split(/\s+/)[0] : String(email || '').split('@')[0];
}
/** Greeting key by local hour. */
export const greetingKey = (h) => (h < 5 ? 'ws.night' : h < 12 ? 'ws.morning' : h < 18 ? 'ws.day' : 'ws.evening');
/** Most recently changed first. */
export const byUpdated = (list) => [...(list || [])].sort((a, b) => new Date(b.updated_at || b.created_at) - new Date(a.updated_at || a.created_at));

/**
 * Notification types that ask a CLIENT to act. Phase 1A: `project_status` is informational and is no
 * longer an action; admin-only types (project_created, new_user, review_decision) never reach a client.
 */
export const ATTENTION_TYPES = ['review_request', 'message', 'comment'];

/**
 * Unread client notifications that still need an action.
 * Pass what is known about the current state; unknown (null) inputs are not used to drop items.
 *   unreadThreadIds — Set of threads with unread studio messages
 *   pendingRoundIds — Set of review rounds still waiting for a decision
 *   projectIds      — Set of the client's existing projects
 * Returns { items, stale } where `stale` are ids of unread notifications whose subject is already
 * handled (thread read, round decided) or no longer exists (project deleted) — safe to mark as read.
 */
export function attentionItems(notifications = [], { unreadThreadIds = null, pendingRoundIds = null, projectIds = null } = {}) {
  const items = []; const stale = [];
  for (const n of notifications) {
    if (!n || n.read_at || !ATTENTION_TYPES.includes(n.type)) continue;
    const p = n.payload || {};
    const gone = projectIds && p.project_id && !projectIds.has(p.project_id);
    const handled = (n.type === 'message' && unreadThreadIds && p.thread_id && !unreadThreadIds.has(p.thread_id))
      || (n.type === 'review_request' && pendingRoundIds && p.round_id && !pendingRoundIds.has(p.round_id));
    if (gone || handled) stale.push(n.id); else items.push(n);
  }
  return { items, stale };
}
/** Kept for compatibility (3.3 API): unread actionable notifications without state checks. */
export const needsAttention = (notifications = []) => attentionItems(notifications).items;

/** i18n key for a thread line in the activity feed: who wrote the last message. */
export const threadActivityKey = (th) => (th?.last_from_admin ? 'ws.actThreadStudio' : 'ws.actThreadMe');

/**
 * Merge notifications, threads and files into one activity feed.
 * A thread whose last message came from the studio is already represented by its `message`
 * notification, so it is not repeated. The user's own last message has no notification and is
 * shown as «Вы отправили сообщение» (never as an incoming one).
 */
export function buildActivity({ notifications = [], threads = [], files = [] }, limit = 6) {
  const items = [];
  const threadIdsInNotifs = new Set(notifications.map((n) => n.payload?.thread_id).filter(Boolean));
  notifications.forEach((n) => items.push({ kind: 'notif', at: n.created_at, n }));
  threads.filter((th) => !(th.last_from_admin && threadIdsInNotifs.has(th.id)))
    .forEach((th) => items.push({ kind: 'thread', at: th.last_message_at, th, key: threadActivityKey(th) }));
  files.forEach((f) => items.push({ kind: 'file', at: f.created_at, f }));
  return items.filter((i) => i.at).sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, limit);
}

/** Route that a notification link points to, for existence checks before navigation. */
export function linkTarget(link = '') {
  const m = /^#\/(projects|messages)\/([0-9a-f-]{36})/i.exec(String(link));
  return m ? { kind: m[1] === 'projects' ? 'project' : 'thread', id: m[2] } : null;
}
