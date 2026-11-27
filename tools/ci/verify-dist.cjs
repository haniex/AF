#!/usr/bin/env node
// =====================================================================
// AF STUDIO — verification of the production build (Phase 1B). No dependencies.
//
//   npm run build && npm run verify:dist          (= node tools/ci/verify-dist.cjs [dist])
//   AF_BASE=/AF/ is the default public sub-path.
//
// Fails (exit 1) when the build in dist/ would not behave like the unbuilt site:
//   pages      — index/admin/404/project present; 404.html & project.html byte-identical
//   html       — same CSP, same <body>, same CSS files in the same order, external <script> with SRI kept,
//                no inline scripts, exactly one module entry, every local src/href exists, base = /AF/
//   chunks     — every relative / mapped import of every JS chunk exists; no "/assets/" without base
//   cdn        — supabase-js, three.js, GSAP, jsPDF CDN URLs are still in the code (not lost, not bundled)
//   static     — css/, images/, classic scripts, favicons copied byte-for-byte; every image path of works.js exists
//   leaks      — no secrets (same rules as static-checks), no server code, no repo-only files or folders
// Never prints secret values: only file, rule and line.
// =====================================================================
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { SECRET_RULES } = require('./static-checks.cjs');

const ROOT = path.resolve(__dirname, '..', '..');
const DIST = path.resolve(ROOT, process.argv[2] || 'dist');
const BASE = (process.env.AF_BASE || '/AF/').replace(/\/?$/, '/');

// Keep in sync with STATIC_COPY in vite.config.js
const STATIC = ['css', 'images', 'js/boot-watchdog.js', 'js/legacy-redirect.js', '404.html', 'project.html', '.nojekyll',
  'favicon.svg', 'favicon-16x16.png', 'favicon-32x32.png', 'apple-touch-icon.png'];
const PAGES = ['index.html', 'admin.html'];
const TOP_ALLOWED = new Set(['index.html', 'admin.html', '404.html', 'project.html', '.nojekyll', 'assets', 'css', 'images', 'js',
  'favicon.svg', 'favicon-16x16.png', 'favicon-32x32.png', 'apple-touch-icon.png']);
const CDN_MUST = [
  ['supabase-js 2.119.2 (ESM)', 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/+esm'],
  ['three.js r170 (3D Lab)', 'cdn.jsdelivr.net/npm/three@'],
  ['three.js version 0.170.0', '0.170.0'],
  ['three.js r134 (classic loader)', 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r134/three.min.js'],
  ['jsPDF 2.5.1 (moodboard export)', 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js'],
  ['glTF demo assets pinned commit', 'e124e8d8d7330a5372bc2b4d00d39a4a9d7997ea'],
];
const SERVER_MARKERS = [
  ['Deno runtime API', /\bDeno\.(?:env|serve|readTextFile)\b/g],
  ['server secret name', /\b(?:SUPABASE_SERVICE_ROLE_KEY|GEMINI_API_KEY|RESEND_API_KEY|TELEGRAM_BOT_TOKEN|WEBHOOK_SECRET|AF_SERVICE_KEY)\b/g],
  ['service_role', /\bservice_role\b/g],
];
const FORBIDDEN_DIRS = new Set(['supabase', 'docs', 'tests', 'tools', '.github', 'node_modules', '.git']);
const FORBIDDEN_EXT = /\.(ts|sql|toml|md|map|cjs|mjs|sha256)$/i;
const FORBIDDEN_NAMES = new Set(['package.json', 'package-lock.json', 'vite.config.js', '.gitignore', '.env.example']);

// ------------------------------------------------------------------ helpers
const results = [];
const check = (name, fn) => {
  let issues = []; let info = '';
  try { const r = fn() || {}; issues = r.issues || []; info = r.info || ''; } catch (e) { issues = [`crashed: ${e.message}`]; }
  results.push({ name, issues, info });
};
const read = (p) => fs.readFileSync(p, 'utf8');
const sha = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const rel = (p) => path.relative(DIST, p).split(path.sep).join('/');
const lineOf = (src, idx) => src.slice(0, idx).split('\n').length;
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}
const cssLinks = (h) => [...h.matchAll(/<link\b[^>]*\brel="stylesheet"[^>]*\bhref="(css\/[^"]+)"[^>]*>/g)].map((m) => m[1]);
const csp = (h) => (/<meta http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(h) || [])[1] || null;
const body = (h) => ((/<body\b[\s\S]*<\/body>/.exec(h) || [])[0] || '').replace(/\r\n/g, '\n').trim();
const extScripts = (h) => [...h.matchAll(/<script\b[^>]*\bsrc="https:[^"]+"[^>]*><\/script>/g)].map((m) => m[0]);
const isExternal = (u) => /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(u);
/** dist path of a local URL used in an HTML page located at dist root; null = wrong base */
function localTarget(u) {
  const clean = u.split('#')[0].split('?')[0];
  if (clean.startsWith(BASE)) return path.join(DIST, decodeURI(clean.slice(BASE.length)));
  if (clean.startsWith('/')) return null;
  return path.join(DIST, decodeURI(clean));
}

if (!fs.existsSync(DIST) || !fs.statSync(DIST).isDirectory()) {
  console.log(`✗ dist folder not found: ${DIST} — run "npm run build" first`);
  process.exit(1);
}

// ------------------------------------------------------------------ pages
check('pages', () => {
  const issues = [];
  for (const p of [...PAGES, '404.html', 'project.html']) if (!fs.existsSync(path.join(DIST, p))) issues.push(`missing ${p}`);
  for (const p of ['404.html', 'project.html']) {
    const a = path.join(ROOT, p); const b = path.join(DIST, p);
    if (fs.existsSync(b) && sha(a) !== sha(b)) issues.push(`${p} differs from the source (must be copied byte-for-byte: CSP hash / redirect)`);
  }
  return { issues, info: 'index.html, admin.html, 404.html, project.html' };
});

// ------------------------------------------------------------------ html
check('html', () => {
  const issues = [];
  for (const page of PAGES) {
    const dp = path.join(DIST, page);
    if (!fs.existsSync(dp)) continue;
    const src = read(path.join(ROOT, page)); const out = read(dp);
    const sc = cssLinks(src); const oc = cssLinks(out);
    if (JSON.stringify(sc) !== JSON.stringify(oc)) issues.push(`${page}: CSS order changed — source [${sc.join(', ')}] vs dist [${oc.join(', ')}]`);
    if (/<!--af-css:/.test(out)) issues.push(`${page}: CSS placeholder left in the output`);
    if (/<link\b[^>]*rel="stylesheet"[^>]*href="[^"]*assets\/[^"]+\.css"/.test(out)) issues.push(`${page}: Vite bundled CSS appeared (CSS must stay as separate files)`);
    if (csp(src) !== csp(out)) issues.push(`${page}: Content-Security-Policy meta differs from the source`);
    if (body(src) !== body(out)) issues.push(`${page}: <body> markup differs from the source`);
    for (const tag of extScripts(src)) if (!out.includes(tag)) issues.push(`${page}: external script changed or lost: ${tag.slice(0, 90)}…`);
    for (const m of out.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
      if (!/\bsrc=/.test(m[1]) && m[2].trim()) issues.push(`${page}:${lineOf(out, m.index)} inline <script> (blocked by CSP script-src 'self')`);
    }
    const mods = [...out.matchAll(/<script\b[^>]*type="module"[^>]*\bsrc="([^"]+)"[^>]*>/g)].map((m) => m[1]);
    if (mods.length !== 1) issues.push(`${page}: expected exactly 1 module entry, found ${mods.length}`);
    for (const u of mods) if (!u.startsWith(BASE + 'assets/')) issues.push(`${page}: module entry is not a bundled chunk under ${BASE}assets/: ${u}`);
    if (/<link\b[^>]*rel="modulepreload"[^>]*href="js\/main\.js"/.test(out)) issues.push(`${page}: modulepreload still points at the unbundled js/main.js`);
    for (const m of out.matchAll(/\b(?:src|href)="([^"]+)"/g)) {
      const u = m[1];
      if (isExternal(u)) continue;
      const t = localTarget(u);
      if (t === null) issues.push(`${page}:${lineOf(out, m.index)} absolute path without base ${BASE}: ${u}`);
      else if (!fs.existsSync(t)) issues.push(`${page}:${lineOf(out, m.index)} missing file for ${u}`);
    }
  }
  return { issues, info: 'CSP, body, CSS order, SRI scripts, entry, local links' };
});

// ------------------------------------------------------------------ chunks
const chunkFiles = fs.existsSync(path.join(DIST, 'assets')) ? walk(path.join(DIST, 'assets')).filter((f) => f.endsWith('.js')) : [];
check('chunks', () => {
  const issues = [];
  if (!chunkFiles.length) issues.push('no JS chunks in dist/assets');
  for (const f of chunkFiles) {
    const s = read(f);
    for (const m of s.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s*)["'`](\.\.?\/[^"'`]+?\.js)["'`]/g)) {
      if (!fs.existsSync(path.resolve(path.dirname(f), m[1]))) issues.push(`${rel(f)}: import of missing ${m[1]}`);
    }
    for (const m of s.matchAll(/["'`]((?:assets)\/[^"'`]+?\.(?:js|css))["'`]/g)) {
      if (!fs.existsSync(path.join(DIST, m[1]))) issues.push(`${rel(f)}: mapped dependency missing ${m[1]}`);
    }
    for (const m of s.matchAll(new RegExp('["\'`](' + BASE.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&') + '[^"\'`]+?)["\'`]', 'g'))) {
      const t = path.join(DIST, m[1].slice(BASE.length).split(/[?#]/)[0]);
      if (/\.\w+$/.test(t) && !fs.existsSync(t)) issues.push(`${rel(f)}: missing ${m[1]}`);
    }
    for (const m of s.matchAll(/["'`]\/assets\//g)) issues.push(`${rel(f)}:${lineOf(s, m.index)} "/assets/" without base ${BASE}`);
  }
  const big = chunkFiles.map((f) => [rel(f), fs.statSync(f).size]).sort((a, b) => b[1] - a[1])[0];
  return { issues, info: `${chunkFiles.length} chunks${big ? `, largest ${big[0]} ${(big[1] / 1024).toFixed(1)} KB` : ''}` };
});

// ------------------------------------------------------------------ cdn
check('cdn', () => {
  const all = chunkFiles.map(read).join('\n');
  const issues = CDN_MUST.filter(([, s]) => !all.includes(s)).map(([l, s]) => `not found in the bundle: ${l} (${s})`);
  if (!/sb_publishable_/.test(all)) issues.push('public Supabase config (js/config.js) not found in the bundle');
  return { issues, info: 'supabase-js, three r170 + r134, jsPDF, glTF demo commit, public config' };
});

// ------------------------------------------------------------------ static
check('static', () => {
  const issues = [];
  let files = 0;
  for (const s of STATIC) {
    const a = path.join(ROOT, s); const b = path.join(DIST, s);
    if (!fs.existsSync(a)) { issues.push(`source missing: ${s}`); continue; }
    const list = fs.statSync(a).isDirectory() ? walk(a).map((f) => path.relative(ROOT, f)) : [s];
    for (const r of list) {
      files++;
      const df = path.join(DIST, r);
      if (!fs.existsSync(df)) issues.push(`not copied: ${r.split(path.sep).join('/')}`);
      else if (sha(path.join(ROOT, r)) !== sha(df)) issues.push(`differs from source: ${r.split(path.sep).join('/')}`);
    }
  }
  const works = read(path.join(ROOT, 'js/data/works.js'));
  const imgs = [...new Set([...works.matchAll(/["'](images\/[^"']+)["']/g)].map((m) => m[1]))];
  for (const i of imgs) if (!fs.existsSync(path.join(DIST, i))) issues.push(`portfolio image missing in dist: ${i}`);
  const jsDir = path.join(DIST, 'js');
  if (fs.existsSync(jsDir)) {
    const extra = walk(jsDir).map(rel).filter((r) => !['js/boot-watchdog.js', 'js/legacy-redirect.js'].includes(r));
    if (extra.length) issues.push(`unbundled modules copied into dist/js: ${extra.slice(0, 5).join(', ')}${extra.length > 5 ? '…' : ''}`);
  }
  return { issues, info: `${files} files copied 1:1, ${imgs.length} portfolio image paths resolved` };
});

// ------------------------------------------------------------------ leaks
check('leaks', () => {
  const issues = [];
  const files = walk(DIST);
  for (const top of fs.readdirSync(DIST)) if (!TOP_ALLOWED.has(top)) issues.push(`unexpected top-level entry in dist: ${top}`);
  for (const f of files) {
    const r = rel(f); const parts = r.split('/');
    if (parts.some((p) => FORBIDDEN_DIRS.has(p))) issues.push(`repository-only folder in dist: ${r}`);
    if (FORBIDDEN_EXT.test(r)) issues.push(`server / repository file type in dist: ${r}`);
    if (FORBIDDEN_NAMES.has(path.basename(r)) || /^\.env/.test(path.basename(r))) issues.push(`repository file in dist: ${r}`);
    if (!/\.(html|js|css|svg|txt|json)$/i.test(r)) continue;
    const s = read(f);
    for (const [label, re] of SECRET_RULES) { re.lastIndex = 0; for (const m of s.matchAll(re)) issues.push(`${r}:${lineOf(s, m.index)} looks like a ${label} (value hidden)`); }
    for (const [label, re] of SERVER_MARKERS) { re.lastIndex = 0; for (const m of s.matchAll(re)) issues.push(`${r}:${lineOf(s, m.index)} ${label}`); }
  }
  const total = files.reduce((n, f) => n + fs.statSync(f).size, 0);
  return { issues, info: `${files.length} files, ${(total / 1024 / 1024).toFixed(2)} MB` };
});

// ------------------------------------------------------------------ report
let failed = 0;
console.log(`AF STUDIO — dist verification (${rel(DIST) || DIST}, base ${BASE})`);
for (const r of results) {
  console.log(`${r.issues.length ? '✗' : '✓'} ${r.name}: ${r.issues.length} finding(s)${r.info ? ' — ' + r.info : ''}`);
  r.issues.forEach((i) => console.log('    ' + i));
  if (r.issues.length) failed++;
}
process.exitCode = failed ? 1 : 0;
