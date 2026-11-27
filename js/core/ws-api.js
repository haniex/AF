// =====================================================================
// AF STUDIO Phase 3 — data layer of the universal workspace.
// Every query goes through Supabase with RLS (supabase/migrations/20261128000001_workspace.sql):
// the browser never decides who may read what. Files live in the private bucket «workspace-files»
// and are opened through short-lived signed URLs.
// =====================================================================
import { supabase, signedUrl, signedUrls } from '../lib/supabase.js';
import { CONFIG } from '../config.js';
import { auth } from './auth.js';
import { uid } from './ui.js';
import { checkUpload, safeName, ENTITY_TYPES } from './ws-model.js';

export const BUCKET = 'workspace-files';
const KNOWN_ERR = ['bad_project', 'bad_folder', 'bad_document', 'bad_path', 'folder_cycle', 'file_type', 'file_too_big', 'file_missing', 'rate_limited', 'forbidden', 'unauthorized'];

/** Normalised error: e.code ('not_installed' | 'conflict' | known server code | 'generic'), e.i18n key. */
function fail(err, fallback = 'generic') {
  if (err?.i18n) return err;
  const msg = String(err?.message || '');
  const e = new Error(msg || fallback);
  const notInstalled = ['PGRST202', 'PGRST205', '42P01', '42883'].includes(err?.code) || /Could not find the (function|table)|does not exist/i.test(msg);
  e.code = notInstalled ? 'not_installed' : (KNOWN_ERR.find((k) => msg.includes(k)) || (err?.code === '42501' ? 'forbidden' : fallback));
  e.i18n = 'w3.err.' + e.code;
  e.detail = [err?.code, msg].filter(Boolean).join(' · ').slice(0, 160);
  e.cause = err;
  if (e.code === 'generic' || e.code === 'not_installed') console.error('[AF workspace]', err);
  return e;
}
const must = ({ data, error }) => { if (error) throw fail(error); return data; };
const emit = (type, detail = {}) => window.dispatchEvent(new CustomEvent('ws:changed', { detail: { type, ...detail } }));
export const onChanged = (fn) => { const h = (e) => fn(e.detail || {}); window.addEventListener('ws:changed', h); return () => window.removeEventListener('ws:changed', h); };

// ---------------------------------------------------------------- workspace
let wsCache = { user: null, id: null, pending: null };
/** Id of the caller's personal workspace (created on first use). */
export async function workspaceId() {
  const me = auth.user?.id;
  if (!me) throw fail({ message: 'unauthorized' });
  if (wsCache.user === me && wsCache.id) return wsCache.id;
  if (wsCache.user === me && wsCache.pending) return wsCache.pending;
  wsCache = { user: me, id: null, pending: null };
  wsCache.pending = supabase.rpc('ws_ensure_personal').then(({ data, error }) => {
    wsCache.pending = null;
    if (error || !data) throw fail(error || { message: 'generic' });
    if (wsCache.user === me) wsCache.id = data;
    return data;
  });
  return wsCache.pending;
}
auth.on?.('signedout', () => { wsCache = { user: null, id: null, pending: null }; });

const live = (q) => q.is('deleted_at', null);

// ---------------------------------------------------------------- projects
const P_COLS = 'id,workspace_id,title,description,icon,color,cover_path,status,archived_at,deleted_at,created_at,updated_at';
export async function listProjects({ archived = null } = {}) {
  const ws = await workspaceId();
  let q = live(supabase.from('ws_projects').select(P_COLS).eq('workspace_id', ws)).order('updated_at', { ascending: false }).limit(1000);
  if (archived === true) q = q.eq('status', 'archived');
  if (archived === false) q = q.eq('status', 'active');
  return must(await q);
}
export async function getProject(id) {
  if (!/^[0-9a-f-]{36}$/i.test(String(id))) return null;
  await workspaceId();
  return must(await supabase.from('ws_projects').select(P_COLS).eq('id', id).maybeSingle());
}
export async function createProject(v) {
  const ws = await workspaceId();
  const row = must(await supabase.from('ws_projects').insert({ workspace_id: ws, title: v.title, description: v.description || '', icon: v.icon || 'projects', color: v.color || 'gray' }).select(P_COLS).single());
  emit('project', { id: row.id }); return row;
}
export async function updateProject(id, patch) {
  const row = must(await supabase.from('ws_projects').update(patch).eq('id', id).select(P_COLS).single());
  emit('project', { id }); return row;
}
export const archiveProject = (id, on = true) => updateProject(id, { status: on ? 'archived' : 'active' });

/** Uploads a cover image of a project (same private bucket, «covers» folder). */
export async function uploadCover(projectId, file) {
  const ws = await workspaceId();
  const v = checkUpload(file, 10);
  if (v.error || !['png', 'jpg', 'jpeg', 'webp', 'avif', 'gif'].includes(v.ext)) throw Object.assign(new Error('file_type'), { i18n: v.error || 'w3.err.file_type', mb: v.mb });
  const path = `${ws}/covers/${uid()}-${safeName(file.name)}`;
  must(await supabase.storage.from(BUCKET).upload(path, file, { contentType: v.mime, upsert: false }));
  return updateProject(projectId, { cover_path: path });
}
export async function coverUrls(projects) {
  const paths = (projects || []).map((p) => p.cover_path).filter(Boolean);
  return paths.length ? signedUrls(BUCKET, paths) : {};
}

// ---------------------------------------------------------------- folders
const F_COLS = 'id,workspace_id,project_id,parent_id,name,color,created_at,updated_at';
export async function listFolders({ projectId } = {}) {
  const ws = await workspaceId();
  let q = supabase.from('ws_folders').select(F_COLS).eq('workspace_id', ws).limit(2000);
  if (projectId !== undefined) q = projectId ? q.eq('project_id', projectId) : q.is('project_id', null);
  return must(await q);
}
export async function createFolder({ name, projectId = null, parentId = null }) {
  const ws = await workspaceId();
  const row = must(await supabase.from('ws_folders').insert({ workspace_id: ws, name, project_id: projectId, parent_id: parentId }).select(F_COLS).single());
  emit('folder', { id: row.id }); return row;
}
export async function updateFolder(id, patch) {
  const row = must(await supabase.from('ws_folders').update(patch).eq('id', id).select(F_COLS).single());
  emit('folder', { id }); return row;
}
export async function deleteFolder(id) { must(await supabase.rpc('ws_delete_folder', { p_id: id })); emit('folder', { id }); }

// ---------------------------------------------------------------- documents
const D_LIST = 'id,workspace_id,project_id,folder_id,title,word_count,deleted_at,created_at,updated_at';
const D_FULL = D_LIST + ',content_html,content_text,updated_by';
export async function listDocuments({ projectId, folderId, limit = 2000 } = {}) {
  const ws = await workspaceId();
  let q = live(supabase.from('ws_documents').select(D_LIST).eq('workspace_id', ws)).order('updated_at', { ascending: false }).limit(limit);
  if (projectId !== undefined) q = projectId ? q.eq('project_id', projectId) : q.is('project_id', null);
  if (folderId !== undefined) q = folderId ? q.eq('folder_id', folderId) : q.is('folder_id', null);
  return must(await q);
}
export async function getDocument(id) {
  if (!/^[0-9a-f-]{36}$/i.test(String(id))) return null;
  await workspaceId();
  return must(await supabase.from('ws_documents').select(D_FULL).eq('id', id).maybeSingle());
}
export async function createDocument({ title = '', projectId = null, folderId = null, html = '', text = '', words = 0 } = {}) {
  const ws = await workspaceId();
  const row = must(await supabase.from('ws_documents').insert({ workspace_id: ws, title, project_id: projectId, folder_id: folderId, content_html: html, content_text: text, word_count: words }).select(D_FULL).single());
  emit('document', { id: row.id }); return row;
}
/**
 * Saves a document. `base` = updated_at the editor started from: when the row was changed elsewhere
 * (another tab or device) nothing is written and an error with code 'conflict' is thrown.
 */
export async function saveDocument(id, patch, { base = null, force = false } = {}) {
  let q = supabase.from('ws_documents').update(patch).eq('id', id);
  if (base && !force) q = q.eq('updated_at', base);
  const { data, error } = await q.select(D_FULL);
  if (error) throw fail(error);
  if (!data?.length) { const e = new Error('conflict'); e.code = 'conflict'; e.i18n = 'w3.err.conflict'; throw e; }
  emit('document', { id, quiet: true });
  return data[0];
}
export async function updateDocument(id, patch) {
  const row = must(await supabase.from('ws_documents').update(patch).eq('id', id).select(D_LIST).single());
  emit('document', { id }); return row;
}
export async function duplicateDocument(id, suffix) {
  const d = await getDocument(id); if (!d) throw fail({ message: 'generic' });
  return createDocument({ title: `${d.title || ''} ${suffix}`.trim().slice(0, 200), projectId: d.project_id, folderId: d.folder_id, html: d.content_html, text: d.content_text, words: d.word_count });
}
export async function listVersions(documentId) {
  return must(await supabase.from('ws_document_versions').select('id,title,word_count,created_at,created_by').eq('document_id', documentId).order('created_at', { ascending: false }).limit(50));
}
export async function getVersion(id) { return must(await supabase.from('ws_document_versions').select('*').eq('id', id).maybeSingle()); }
export async function saveVersion(doc) {
  return must(await supabase.from('ws_document_versions').insert({ document_id: doc.id, workspace_id: doc.workspace_id, title: doc.title || '', content_html: doc.content_html || '', word_count: doc.word_count || 0 }).select('id,created_at').single());
}

// ---------------------------------------------------------------- files
const FL_COLS = 'id,workspace_id,project_id,folder_id,path,name,ext,mime,size,deleted_at,created_at,updated_at,created_by';
export async function listFiles({ projectId, folderId, limit = 3000 } = {}) {
  const ws = await workspaceId();
  let q = live(supabase.from('ws_files').select(FL_COLS).eq('workspace_id', ws)).order('created_at', { ascending: false }).limit(limit);
  if (projectId !== undefined) q = projectId ? q.eq('project_id', projectId) : q.is('project_id', null);
  if (folderId !== undefined) q = folderId ? q.eq('folder_id', folderId) : q.is('folder_id', null);
  return must(await q);
}
export async function getFile(id) {
  if (!/^[0-9a-f-]{36}$/i.test(String(id))) return null;
  await workspaceId();
  return must(await supabase.from('ws_files').select(FL_COLS).eq('id', id).maybeSingle());
}

/**
 * Uploads one file with progress: object → private bucket (XHR, so progress is reported),
 * then the metadata row (the server re-checks type and size from the stored object).
 * Returns { promise, abort }.
 */
export function uploadFile(file, { projectId = null, folderId = null, onProgress } = {}) {
  let xhr = null; let aborted = false;
  const promise = (async () => {
    const v = checkUpload(file);
    if (v.error) throw Object.assign(new Error(v.error), { code: v.error.split('.').pop(), i18n: v.error, mb: v.mb });
    const ws = await workspaceId();
    const { data: s } = await supabase.auth.getSession();
    const token = s?.session?.access_token;
    if (!token) throw fail({ message: 'unauthorized' });
    const path = `${ws}/${uid()}/${safeName(file.name)}`;
    await new Promise((resolve, reject) => {
      xhr = new XMLHttpRequest();
      xhr.open('POST', `${CONFIG.SUPABASE_URL}/storage/v1/object/${BUCKET}/${path.split('/').map(encodeURIComponent).join('/')}`);
      xhr.setRequestHeader('Authorization', 'Bearer ' + token);
      xhr.setRequestHeader('apikey', CONFIG.SUPABASE_ANON_KEY);
      xhr.setRequestHeader('x-upsert', 'false');
      xhr.setRequestHeader('cache-control', 'max-age=3600');
      xhr.setRequestHeader('Content-Type', v.mime);
      xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(e.loaded / e.total); };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) { onProgress?.(1); resolve(); return; }
        let msg = ''; try { msg = JSON.parse(xhr.responseText).message || ''; } catch (_) { msg = xhr.responseText; }
        reject(fail({ message: /mime|type/i.test(msg) ? 'file_type' : /size|large/i.test(msg) || xhr.status === 413 ? 'file_too_big' : (xhr.status === 403 ? 'forbidden' : msg) }));
      };
      xhr.onerror = () => reject(Object.assign(new Error('network'), { code: 'network', i18n: 'errors.network' }));
      xhr.onabort = () => reject(Object.assign(new Error('aborted'), { code: 'aborted', i18n: 'w3.fl.aborted' }));
      xhr.send(file);
    });
    if (aborted) throw Object.assign(new Error('aborted'), { code: 'aborted', i18n: 'w3.fl.aborted' });
    const { data, error } = await supabase.from('ws_files').insert({
      workspace_id: ws, project_id: projectId, folder_id: folderId, path, name: file.name.slice(0, 200), mime: v.mime, size: file.size, ext: v.ext,
    }).select(FL_COLS).single();
    if (error) { await supabase.storage.from(BUCKET).remove([path]); throw fail(error); }
    emit('file', { id: data.id });
    return data;
  })();
  return { promise, abort: () => { aborted = true; xhr?.abort(); } };
}
export async function updateFile(id, patch) {
  const row = must(await supabase.from('ws_files').update(patch).eq('id', id).select(FL_COLS).single());
  emit('file', { id }); return row;
}
export const fileUrl = (f, { download = false } = {}) => signedUrl(BUCKET, f.path, download ? { download: f.name } : {});
export const fileThumbs = (files) => {
  const imgs = (files || []).filter((f) => ['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif'].includes(f.ext)).map((f) => f.path);
  return imgs.length ? signedUrls(BUCKET, imgs) : Promise.resolve({});
};

// ---------------------------------------------------------------- tasks
const T_COLS = 'id,workspace_id,project_id,document_id,title,description,status,priority,due_date,sort,completed_at,deleted_at,created_at,updated_at';
export async function listTasks({ projectId, documentId, limit = 3000 } = {}) {
  const ws = await workspaceId();
  let q = live(supabase.from('ws_tasks').select(T_COLS).eq('workspace_id', ws)).order('sort', { ascending: true }).limit(limit);
  if (projectId !== undefined) q = projectId ? q.eq('project_id', projectId) : q.is('project_id', null);
  if (documentId) q = q.eq('document_id', documentId);
  return must(await q);
}
export async function getTask(id) {
  if (!/^[0-9a-f-]{36}$/i.test(String(id))) return null;
  await workspaceId();
  return must(await supabase.from('ws_tasks').select(T_COLS).eq('id', id).maybeSingle());
}
export async function createTask(v) {
  const ws = await workspaceId();
  const row = must(await supabase.from('ws_tasks').insert({
    workspace_id: ws, title: v.title, description: v.description || '', status: v.status || 'todo', priority: v.priority || 'medium',
    due_date: v.due_date || null, project_id: v.project_id || null, document_id: v.document_id || null, sort: v.sort ?? Date.now() / 1000,
  }).select(T_COLS).single());
  emit('task', { id: row.id }); return row;
}
export async function updateTask(id, patch) {
  const row = must(await supabase.from('ws_tasks').update(patch).eq('id', id).select(T_COLS).single());
  emit('task', { id, quiet: true }); return row;
}

// ---------------------------------------------------------------- trash (projects, documents, files, tasks)
const TABLE = { project: 'ws_projects', document: 'ws_documents', file: 'ws_files', task: 'ws_tasks', folder: 'ws_folders' };
export async function trash(type, id) { must(await supabase.from(TABLE[type]).update({ deleted_at: new Date().toISOString() }).eq('id', id)); emit(type, { id }); }
export async function restore(type, id) { must(await supabase.from(TABLE[type]).update({ deleted_at: null }).eq('id', id)); emit(type, { id }); }
export async function listTrash() {
  const ws = await workspaceId();
  const sel = (tb, cols) => supabase.from(tb).select(cols).eq('workspace_id', ws).not('deleted_at', 'is', null).order('deleted_at', { ascending: false }).limit(500);
  const [p, d, f, tk] = await Promise.all([sel('ws_projects', 'id,title,color,icon,deleted_at'), sel('ws_documents', 'id,title,project_id,deleted_at'), sel('ws_files', 'id,name,ext,size,path,project_id,deleted_at'), sel('ws_tasks', 'id,title,project_id,deleted_at')]);
  return { project: must(p), document: must(d), file: must(f), task: must(tk) };
}
/** Permanent deletion. Files (and the files of a project) are removed from Storage first. */
export async function purge(type, id) {
  if (type === 'file' || type === 'project') {
    const files = type === 'file' ? [must(await supabase.from('ws_files').select('path').eq('id', id).maybeSingle())].filter(Boolean)
      : must(await supabase.from('ws_files').select('path').eq('project_id', id).limit(5000));
    const paths = files.map((x) => x.path);
    if (type === 'project') { const p = must(await supabase.from('ws_projects').select('cover_path').eq('id', id).maybeSingle()); if (p?.cover_path) paths.push(p.cover_path); }
    for (let i = 0; i < paths.length; i += 100) must(await supabase.storage.from(BUCKET).remove(paths.slice(i, i + 100)));
  }
  must(await supabase.from(TABLE[type]).delete().eq('id', id));
  emit(type, { id });
}

// ---------------------------------------------------------------- favorites & recent
let favCache = { user: null, set: null };
export async function favorites(force = false) {
  if (!force && favCache.user === auth.user?.id && favCache.set) return favCache.set;
  await workspaceId();
  const rows = must(await supabase.from('ws_favorites').select('entity_type,entity_id,created_at').eq('user_id', auth.user.id).order('created_at', { ascending: false }).limit(500));
  favCache = { user: auth.user.id, set: new Set(rows.map((r) => r.entity_type + ':' + r.entity_id)), rows };
  return favCache.set;
}
export const favoriteRows = async (force = false) => { await favorites(force); return favCache.rows || []; };
export async function toggleFavorite(type, id) {
  const set = await favorites(); const k = type + ':' + id;
  if (set.has(k)) {
    must(await supabase.from('ws_favorites').delete().eq('user_id', auth.user.id).eq('entity_type', type).eq('entity_id', id));
    set.delete(k); favCache.rows = (favCache.rows || []).filter((r) => !(r.entity_type === type && r.entity_id === id));
  } else {
    must(await supabase.from('ws_favorites').insert({ entity_type: type, entity_id: id, workspace_id: await workspaceId() }));
    set.add(k); favCache.rows = [{ entity_type: type, entity_id: id, created_at: new Date().toISOString() }, ...(favCache.rows || [])];
  }
  window.dispatchEvent(new CustomEvent('ws:favorites'));
  return set.has(k);
}
/** Remember that something was opened (best effort, never blocks a page). */
export function touch(type, id) {
  if (!ENTITY_TYPES.includes(type) || !id) return;
  supabase.rpc('ws_touch', { p_type: type, p_id: id }).then(() => {}, () => {});
}
export async function listRecent(limit = 30) {
  await workspaceId();
  return must(await supabase.from('ws_recent').select('entity_type,entity_id,opened_at').eq('user_id', auth.user.id).order('opened_at', { ascending: false }).limit(limit));
}
/** Loads entities by typed ids: [{entity_type, entity_id}] → Map('type:id' → row). Missing / trashed rows are skipped. */
export async function resolveEntities(refs) {
  const by = {}; (refs || []).forEach((r) => { (by[r.entity_type] = by[r.entity_type] || new Set()).add(r.entity_id); });
  const cols = { project: P_COLS, document: D_LIST, folder: F_COLS, file: FL_COLS, task: T_COLS };
  const out = new Map();
  await Promise.all(Object.entries(by).map(async ([type, ids]) => {
    if (!TABLE[type]) return;
    const { data } = await supabase.from(TABLE[type]).select(cols[type]).in('id', [...ids].slice(0, 300));
    (data || []).filter((r) => !r.deleted_at).forEach((r) => out.set(type + ':' + r.id, r));
  }));
  return out;
}

// ---------------------------------------------------------------- activity & search
export async function listActivity({ projectId = null, limit = 30 } = {}) {
  const ws = await workspaceId();
  let q = supabase.from('ws_activity').select('id,entity_type,entity_id,project_id,action,title,meta,created_at').eq('workspace_id', ws).order('created_at', { ascending: false }).limit(limit);
  if (projectId) q = q.eq('project_id', projectId);
  return must(await q);
}
export async function search(query, types = null, limit = 40) {
  await workspaceId();
  return must(await supabase.rpc('ws_search', { p_query: String(query || '').slice(0, 100), p_types: types, p_limit: limit }));
}

/** Every list a workspace page needs, loaded in parallel; failing parts come back as null. */
export async function snapshot({ projects = true, documents = true, files = true, tasks = true, folders = false } = {}) {
  const settle = (on, fn) => (on ? fn().then((v) => v, (e) => { if (e?.code === 'not_installed') throw e; console.warn('[ws]', e); return null; }) : Promise.resolve(null));
  const [p, d, f, tk, fo] = await Promise.all([settle(projects, listProjects), settle(documents, listDocuments), settle(files, listFiles), settle(tasks, listTasks), settle(folders, listFolders)]);
  return { projects: p, documents: d, files: f, tasks: tk, folders: fo };
}
export { fail as wsError };
