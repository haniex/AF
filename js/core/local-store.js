// =====================================================================
// AF STUDIO 2A — small per-user, per-device stores (localStorage).
// Nothing here is a secret or a source of truth: ids of pinned / recently opened
// projects and the user's own quick to-dos. Keys are scoped by user id, so two
// accounts on one device never see each other's lists. Every function is defensive:
// private mode, quota errors and garbage values simply fall back to an empty list.
// =====================================================================
const key = (uid, name) => `af.${name}.${uid || 'anon'}`;
const read = (k) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return Array.isArray(v) ? v : []; } catch (_) { return []; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) { /* private mode / quota */ } };
const emit = (name) => { if (typeof window !== 'undefined' && window.dispatchEvent) window.dispatchEvent(new CustomEvent('af:' + name)); };
const isId = (x) => typeof x === 'string' && /^[\w-]{1,64}$/.test(x);

// ---------------------------------------------------------------- pinned projects («Избранные проекты»)
export const PIN_MAX = 12;
export function getPins(uid) { return read(key(uid, 'pins')).filter(isId).slice(0, PIN_MAX); }
export const isPinned = (uid, id) => getPins(uid).includes(id);
/** Toggles a pin, returns the new state (true = pinned). */
export function togglePin(uid, id) {
  if (!isId(id)) return false;
  const list = getPins(uid);
  const on = !list.includes(id);
  const next = on ? [id, ...list].slice(0, PIN_MAX) : list.filter((x) => x !== id);
  write(key(uid, 'pins'), next); emit('pins');
  return on;
}

// ---------------------------------------------------------------- recently opened projects («Продолжить работу»)
export const VISIT_MAX = 12;
export function getVisits(uid) {
  return read(key(uid, 'visits')).filter((v) => v && isId(v.id) && Number.isFinite(v.at)).slice(0, VISIT_MAX);
}
export function recordVisit(uid, id, now = Date.now()) {
  if (!isId(id)) return;
  const next = [{ id, at: now }, ...getVisits(uid).filter((v) => v.id !== id)].slice(0, VISIT_MAX);
  write(key(uid, 'visits'), next);
}
/**
 * Projects to continue with: recently opened first (only ones that still exist),
 * then the most recently updated ones. Pure (unit-testable).
 */
export function continueList(projects = [], visits = [], limit = 4) {
  const byId = new Map(projects.map((p) => [p.id, p]));
  const out = []; const seen = new Set();
  for (const v of visits) { const p = byId.get(v.id); if (p && !seen.has(p.id)) { out.push({ p, at: v.at, kind: 'opened' }); seen.add(p.id); } }
  const rest = [...projects].sort((a, b) => new Date(b.updated_at || b.created_at) - new Date(a.updated_at || a.created_at));
  for (const p of rest) { if (out.length >= limit) break; if (!seen.has(p.id)) { out.push({ p, at: Date.parse(p.updated_at || p.created_at) || 0, kind: 'updated' }); seen.add(p.id); } }
  return out.slice(0, limit);
}

// ---------------------------------------------------------------- personal quick tasks («Мои задачи», this device only)
export const TASK_MAX = 100;
const cleanTask = (x) => x && isId(x.id) && typeof x.text === 'string' && x.text.trim()
  ? { id: x.id, text: x.text.trim().slice(0, 200), done: !!x.done, at: Number(x.at) || 0 } : null;
export function getTasks(uid) { return read(key(uid, 'tasks')).map(cleanTask).filter(Boolean).slice(0, TASK_MAX); }
function saveTasks(uid, list) { write(key(uid, 'tasks'), list.slice(0, TASK_MAX)); emit('tasks'); }
export function addTask(uid, text, now = Date.now()) {
  const v = String(text || '').trim().slice(0, 200);
  if (!v) return null;
  const task = { id: 't' + now.toString(36) + Math.random().toString(36).slice(2, 7), text: v, done: false, at: now };
  saveTasks(uid, [task, ...getTasks(uid)]);
  return task;
}
export function toggleTask(uid, id) { saveTasks(uid, getTasks(uid).map((x) => (x.id === id ? { ...x, done: !x.done } : x))); }
export function removeTask(uid, id) { saveTasks(uid, getTasks(uid).filter((x) => x.id !== id)); }
export function clearDoneTasks(uid) { saveTasks(uid, getTasks(uid).filter((x) => !x.done)); }
