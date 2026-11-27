// AF AI 3.1 — pure helpers of the chat view (no DOM, no network; unit-tested).
export const OUTPUT_TYPES = ['text', 'social_post', 'video_script', 'email', 'document', 'plan', 'table', 'code', 'html_component', 'image_prompt', 'other'];
export const SCOPES = ['general', 'af_studio'];
export const AF_ONLY = ['brief', 'estimate'];

/** Group conversations by recency: today / yesterday / week / month / older (local time). */
export function groupByDate(list, now = new Date()) {
  const day = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const today = day(now); const DAY = 86400000;
  const buckets = { today: [], yesterday: [], week: [], month: [], older: [] };
  for (const c of list) {
    const ts = day(new Date(c.updated_at || c.created_at || 0));
    const k = ts >= today ? 'today' : ts >= today - DAY ? 'yesterday' : ts >= today - 7 * DAY ? 'week' : ts >= today - 30 * DAY ? 'month' : 'older';
    buckets[k].push(c);
  }
  return Object.entries(buckets).filter(([, v]) => v.length).map(([key, items]) => ({ key, items }));
}
export const filterConversations = (list, q) => {
  const s = String(q || '').trim().toLowerCase().replace(/ё/g, 'е');
  return s ? list.filter((c) => String(c.title || '').toLowerCase().replace(/ё/g, 'е').includes(s)) : list;
};
/** Effective context of a request: ТЗ and estimate always use AF STUDIO data. */
export const effectiveScope = (mode, scope) => (AF_ONLY.includes(mode) ? 'af_studio' : SCOPES.includes(scope) ? scope : 'general');

/** Only real https links from the server are rendered as sources. */
export const safeSourceUrl = (u) => (typeof u === 'string' && /^https:\/\/[^\s"'<>]+$/i.test(u) && u.length <= 2000 ? u : '');

// ---------------------------------------------------------------- Phase 1A: delivery & save status (unit-tested)
/**
 * One request_id per user action. After a network failure the SAME question in the SAME chat is sent
 * again with the same id, so the server can recognise the retry (409 duplicate_request) instead of
 * answering and charging twice. Anything else gets a fresh id.
 */
export function requestIdFor(lastFailed, question, conversationId, makeId) {
  if (lastFailed && lastFailed.q === question && (lastFailed.conv || null) === (conversationId || null)) return lastFailed.id;
  return makeId();
}
/** Errors after which the server may or may not have finished the request (the answer may exist). */
export const UNCERTAIN_ERRORS = ['network', 'provider_timeout'];
/**
 * What happened to the exchange on the server.
 *   'saved'      — stored in the history
 *   'not_saved'  — the answer exists but is NOT in the history (server said saved:false)
 *   'kept_old'   — regenerate: the new answer is stored, the previous one could not be removed
 *   'ephemeral'  — history is off / service mode: nothing was meant to be stored
 */
export function saveStatus(res) {
  if (!res || res.ephemeral || res.saved === null) return 'ephemeral';
  if (res.saved === false) return 'not_saved';
  if (res.save_error === 'previous_answer_kept') return 'kept_old';
  if (res.saved === true) return 'saved';
  return res.conversation_id ? 'saved' : 'ephemeral'; // server before Phase 1A: no `saved` field
}
