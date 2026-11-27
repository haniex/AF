// =====================================================================
// AF STUDIO Phase 3 — pure helpers of the universal workspace (no DOM, no network; unit-tested).
// Constants mirror the CHECK constraints of supabase/migrations/20261128000001_workspace.sql.
// =====================================================================

export const ENTITY_TYPES = ['project', 'document', 'folder', 'file', 'task'];
export const COLORS = ['gray', 'blue', 'teal', 'green', 'amber', 'orange', 'red', 'violet'];
export const PROJECT_ICONS = ['projects', 'layers', 'note', 'image', 'palette', 'lab', 'spark', 'home', 'user', 'heart', 'calc', 'builder', 'portfolio', 'mood'];
export const TASK_STATUSES = ['todo', 'in_progress', 'in_review', 'done'];
export const TASK_PRIORITIES = ['low', 'medium', 'high', 'urgent'];
export const PRIORITY_RANK = { urgent: 0, high: 1, medium: 2, low: 3 };
export const MAX_FILE_MB = 50;

/** File groups for filters and icons. Extensions = the server allowlist (ws_files_validate). */
export const FILE_GROUPS = {
  doc: ['doc', 'docx', 'odt', 'rtf', 'txt', 'md'],
  sheet: ['xls', 'xlsx', 'ods', 'csv'],
  slides: ['ppt', 'pptx', 'odp'],
  pdf: ['pdf'],
  image: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif', 'svg', 'heic'],
  archive: ['zip', 'rar', '7z'],
  media: ['mp3', 'wav', 'm4a', 'mp4', 'mov', 'webm'],
  design: ['glb', 'gltf', 'obj', 'fbx', 'blend', 'stl', 'psd', 'ai', 'fig', 'sketch', 'json'],
};
export const ALLOWED_EXT = Object.values(FILE_GROUPS).flat();
const MIME = {
  pdf: 'application/pdf', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  odt: 'application/vnd.oasis.opendocument.text', ods: 'application/vnd.oasis.opendocument.spreadsheet', odp: 'application/vnd.oasis.opendocument.presentation',
  rtf: 'application/rtf', txt: 'text/plain', md: 'text/markdown', csv: 'text/csv', json: 'application/json',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', svg: 'image/svg+xml', heic: 'image/heic',
  zip: 'application/zip', rar: 'application/vnd.rar', '7z': 'application/x-7z-compressed',
  mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm',
  glb: 'model/gltf-binary', gltf: 'model/gltf+json', stl: 'model/stl', psd: 'image/vnd.adobe.photoshop', ai: 'application/postscript',
};

export const extOf = (name) => { const m = /\.([A-Za-z0-9]{1,10})$/.exec(String(name || '')); return m ? m[1].toLowerCase() : ''; };
export const groupOf = (ext) => Object.keys(FILE_GROUPS).find((g) => FILE_GROUPS[g].includes(String(ext || '').toLowerCase())) || 'other';
/** Content type sent to Storage: a known type for the extension (browsers report many files as ''). */
export const mimeFor = (name) => MIME[extOf(name)] || 'application/octet-stream';

/** Client-side mirror of the server checks (the server decides; this only gives a fast, clear message). */
export function checkUpload(file, maxMB = MAX_FILE_MB) {
  const ext = extOf(file?.name);
  if (!file || !ext || !ALLOWED_EXT.includes(ext)) return { error: 'w3.err.file_type' };
  if (!file.size) return { error: 'w3.err.file_empty' };
  if (file.size > maxMB * 1048576) return { error: 'w3.err.file_too_big', mb: maxMB };
  return { ext, mime: mimeFor(file.name) };
}

/** Safe object name for Storage (keeps the extension, drops anything unusual). */
export function safeName(name) {
  const ext = extOf(name);
  const base = String(name || 'file').replace(/\.[A-Za-z0-9]{1,10}$/, '').normalize('NFKD').replace(/[^\w.-]+/g, '_').replace(/_+/g, '_').replace(/^[._]+/, '').slice(0, 60) || 'file';
  return ext ? `${base}.${ext}` : base;
}

// ---------------------------------------------------------------- sorting / filtering
const norm = (s) => String(s || '').toLowerCase().replace(/ё/g, 'е').trim();
const titleOf = (x) => x?.title ?? x?.name ?? '';
const time = (v) => (v ? Date.parse(v) || 0 : 0);
export function sortItems(list, by = 'updated') {
  const a = [...(list || [])];
  const cmp = {
    updated: (x, y) => time(y.updated_at || y.created_at) - time(x.updated_at || x.created_at),
    created: (x, y) => time(y.created_at) - time(x.created_at),
    name: (x, y) => norm(titleOf(x)).localeCompare(norm(titleOf(y)), 'ru'),
    size: (x, y) => (y.size || 0) - (x.size || 0),
    type: (x, y) => String(x.ext || '').localeCompare(String(y.ext || '')) || norm(titleOf(x)).localeCompare(norm(titleOf(y)), 'ru'),
    due: (x, y) => (x.due_date ? 0 : 1) - (y.due_date ? 0 : 1) || String(x.due_date || '').localeCompare(String(y.due_date || '')) || (PRIORITY_RANK[x.priority] - PRIORITY_RANK[y.priority]),
    priority: (x, y) => (PRIORITY_RANK[x.priority] ?? 9) - (PRIORITY_RANK[y.priority] ?? 9) || String(x.due_date || '9').localeCompare(String(y.due_date || '9')),
    manual: (x, y) => (x.sort || 0) - (y.sort || 0) || time(x.created_at) - time(y.created_at),
  }[by] || (() => 0);
  return a.sort(cmp);
}
export const matches = (item, q) => {
  const n = norm(q); if (!n) return true;
  const hay = norm(`${titleOf(item)} ${item?.description || ''} ${item?.ext || ''}`);
  return n.split(/\s+/).every((w) => hay.includes(w));
};

// ---------------------------------------------------------------- folders
/** Children of a folder (null = root of the scope). Scope = project id or null («no project»). */
export const foldersIn = (folders, projectId, parentId) => (folders || [])
  .filter((f) => (f.project_id || null) === (projectId || null) && (f.parent_id || null) === (parentId || null))
  .sort((a, b) => norm(a.name).localeCompare(norm(b.name), 'ru'));
/** Path from the root to the folder: [root…folder]. Stops on broken / cyclic data. */
export function folderPath(folders, id) {
  const byId = new Map((folders || []).map((f) => [f.id, f]));
  const out = []; const seen = new Set();
  let cur = byId.get(id);
  while (cur && !seen.has(cur.id)) { out.unshift(cur); seen.add(cur.id); cur = cur.parent_id ? byId.get(cur.parent_id) : null; }
  return out;
}
/** Ids of the folder and all its descendants. */
export function subtreeIds(folders, id) {
  const ids = new Set([id]); let grew = true;
  while (grew) { grew = false; for (const f of folders || []) if (f.parent_id && ids.has(f.parent_id) && !ids.has(f.id)) { ids.add(f.id); grew = true; } }
  return ids;
}
/** Flat, indented list of folders of a scope for pickers: [{ folder, depth }]. */
export function folderTree(folders, projectId, parentId = null, depth = 0, out = []) {
  for (const f of foldersIn(folders, projectId, parentId)) { out.push({ folder: f, depth }); if (depth < 12) folderTree(folders, projectId, f.id, depth + 1, out); }
  return out;
}

// ---------------------------------------------------------------- tasks
const pad = (n) => String(n).padStart(2, '0');
/** 'YYYY-MM-DD' → local Date (no UTC shift when formatting a due date). */
export const localDay = (iso) => { const [y, m, d] = String(iso || '').split('-').map(Number); return y ? new Date(y, (m || 1) - 1, d || 1) : null; };
export const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** 'overdue' | 'today' | 'soon' (≤ 3 days) | 'later' | null — for open tasks only. */
export function dueState(task, today = new Date()) {
  if (!task?.due_date || task.status === 'done') return null;
  const t0 = Date.parse(isoDate(today)); const d = Date.parse(task.due_date);
  if (!Number.isFinite(d)) return null;
  const days = Math.round((d - t0) / 86400000);
  return days < 0 ? 'overdue' : days === 0 ? 'today' : days <= 3 ? 'soon' : 'later';
}
/** Open tasks with a due date within `days` (overdue first), for Overview «Ближайшие сроки». */
export function upcoming(tasks, days = 14, today = new Date()) {
  const lim = Date.parse(isoDate(today)) + days * 86400000;
  return sortItems((tasks || []).filter((x) => x.status !== 'done' && !x.deleted_at && x.due_date && Date.parse(x.due_date) <= lim), 'due');
}
/** Sort value between two neighbours (drag & drop in the board). */
export const between = (a, b) => (a == null && b == null ? 1000 : a == null ? b - 1000 : b == null ? a + 1000 : (a + b) / 2);
/** Month grid (Monday first): 6 weeks × 7 days of ISO dates. */
export function monthGrid(year, month) {
  const first = new Date(year, month, 1);
  const shift = (first.getDay() + 6) % 7;
  return Array.from({ length: 42 }, (_, i) => { const d = new Date(year, month, 1 - shift + i); return { iso: isoDate(d), day: d.getDate(), inMonth: d.getMonth() === month }; });
}
export const progress = (tasks) => { const all = (tasks || []).length; const done = (tasks || []).filter((x) => x.status === 'done').length; return { all, done, pct: all ? Math.round((done / all) * 100) : 0 }; };

// ---------------------------------------------------------------- search highlight (escape first, then mark)
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' };
const esc = (v) => String(v ?? '').replace(/[&<>"'`]/g, (c) => ESC[c]);
/** Returns escaped HTML with <mark> around every query word (case / ё-insensitive). */
export function highlight(text, q) {
  const s = String(text ?? ''); const words = norm(q).split(/\s+/).filter((w) => w.length > 0).slice(0, 6);
  if (!words.length || !s) return esc(s);
  const low = s.toLowerCase().replace(/ё/g, 'е');
  const marks = new Array(s.length).fill(false);
  for (const w of words) { let i = low.indexOf(w); while (i !== -1) { for (let k = i; k < i + w.length; k++) marks[k] = true; i = low.indexOf(w, i + w.length); } }
  let out = ''; let on = false;
  for (let i = 0; i < s.length; i++) {
    if (marks[i] && !on) { out += '<mark>'; on = true; } else if (!marks[i] && on) { out += '</mark>'; on = false; }
    out += esc(s[i]);
  }
  return on ? out + '</mark>' : out;
}

// ---------------------------------------------------------------- documents
/** Plain text + word count of editor HTML (used for search and the status line). */
export function textStats(text) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean).length;
  return { words, minutes: Math.max(1, Math.round(words / 200)) };
}
/** Minimal Markdown export of a document body (headings, lists, checklists, quotes, code). DOM-free: works on a node tree. */
export function toMarkdown(nodes) {
  const out = [];
  const inline = (n) => (n.children || []).map((c) => {
    if (c.type === 'text') return c.text;
    const inner = inline(c);
    switch (c.tag) {
      case 'strong': case 'b': return `**${inner}**`;
      case 'em': case 'i': return `*${inner}*`;
      case 's': return `~~${inner}~~`;
      case 'code': return '`' + inner + '`';
      case 'a': return `[${inner}](${c.href || ''})`;
      case 'br': return '\n';
      default: return inner;
    }
  }).join('');
  for (const n of nodes || []) {
    const tx = inline(n).trim();
    switch (n.tag) {
      case 'h1': out.push('# ' + tx); break;
      case 'h2': out.push('## ' + tx); break;
      case 'h3': out.push('### ' + tx); break;
      case 'blockquote': out.push(tx.split('\n').map((l) => '> ' + l).join('\n')); break;
      case 'pre': out.push('```\n' + inline(n) + '\n```'); break;
      case 'hr': out.push('---'); break;
      case 'ul': case 'ol': out.push((n.children || []).filter((c) => c.tag === 'li').map((li, i) => (n.checklist ? `- [${li.checked ? 'x' : ' '}] ` : n.tag === 'ol' ? `${i + 1}. ` : '- ') + inline(li).trim()).join('\n')); break;
      case 'table': {
        const rows = (n.rows || []).map((r) => '| ' + r.join(' | ') + ' |');
        if (rows.length) rows.splice(1, 0, '| ' + (n.rows[0] || []).map(() => '---').join(' | ') + ' |');
        out.push(rows.join('\n')); break;
      }
      default: if (tx) out.push(tx);
    }
  }
  return out.join('\n\n') + '\n';
}
