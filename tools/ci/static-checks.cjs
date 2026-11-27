#!/usr/bin/env node
// =====================================================================
// AF STUDIO — static checks for CI (no dependencies, Node ≥ 18).
//
//   node tools/ci/static-checks.cjs            → all checks
//   node tools/ci/static-checks.cjs imports    → one check (imports | secrets | security | syntax)
//
// imports  — every relative ES import of js/ points to an existing file and an existing named export
// secrets  — no private keys / service keys / API tokens in the repository (publishable keys are allowed)
// security — forbidden browser APIs (eval, new Function, document.write) and unpinned CDN imports
// syntax   — `node --check` for every browser module (copied as .mjs into a temp folder)
// Exit code 1 on any finding. Findings never print secret values — only file, line and rule.
// =====================================================================
'use strict';
const fs = require('fs');
const path = require('path');

const SKIP_DIRS = new Set(['.git', 'node_modules', '.versions', '.metadata', 'test-results', 'shots', 'dist']);
const TEXT_EXT = /\.(js|cjs|mjs|ts|html|css|json|md|sql|toml|yml|yaml|txt|example)$/i;

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}
const rel = (root, p) => path.relative(root, p).split(path.sep).join('/');
const lineOf = (src, idx) => src.slice(0, idx).split('\n').length;

// ------------------------------------------------------------------ imports
const IMPORT_RE = /^\s*import\s+([\s\S]*?)\s+from\s+'([^']+)';?/gm;
const EXPORT_RES = [
  /^export\s+(?:async\s+)?function\*?\s+([\w$]+)/gm,
  /^export\s+(?:const|let|var|class)\s+([\w$]+)/gm,
];
function exportsOf(src) {
  const names = new Set();
  for (const re of EXPORT_RES) for (const m of src.matchAll(re)) names.add(m[1]);
  for (const m of src.matchAll(/^export\s*\{([^}]*)\}/gm)) {
    m[1].split(',').map((s) => s.trim()).filter(Boolean).forEach((s) => names.add(s.split(/\s+as\s+/).pop().trim()));
  }
  if (/^export\s+default\s/m.test(src)) names.add('default');
  return names;
}
function checkImports(root) {
  const issues = [];
  const files = walk(path.join(root, 'js')).filter((f) => f.endsWith('.js'));
  const cache = new Map();
  const exp = (f) => { if (!cache.has(f)) cache.set(f, exportsOf(fs.readFileSync(f, 'utf8'))); return cache.get(f); };
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    for (const m of src.matchAll(IMPORT_RE)) {
      const [, what, spec] = m;
      if (!spec.startsWith('.')) continue;
      const target = path.resolve(path.dirname(f), spec);
      if (!fs.existsSync(target)) { issues.push(`${rel(root, f)}:${lineOf(src, m.index)} missing file ${spec}`); continue; }
      const named = /^\{([\s\S]*)\}$/.exec(what.trim());
      if (!named) continue;
      for (const n of named[1].split(',').map((s) => s.trim().split(/\s+as\s+/)[0].trim()).filter(Boolean)) {
        if (!exp(target).has(n)) issues.push(`${rel(root, f)}:${lineOf(src, m.index)} '${n}' is not exported by ${spec}`);
      }
    }
    for (const m of src.matchAll(/import\(\s*'([^']+)'\s*\)/g)) {
      if (m[1].startsWith('.') && !fs.existsSync(path.resolve(path.dirname(f), m[1]))) issues.push(`${rel(root, f)}:${lineOf(src, m.index)} dynamic import of missing ${m[1]}`);
    }
  }
  return { name: 'imports', checked: files.length, issues };
}

// ------------------------------------------------------------------ secrets
// Patterns of credentials that must never be committed. The project's PUBLISHABLE key
// (sb_publishable_…) and the anon JWT are public by design and are not reported.
const SECRET_RULES = [
  ['supabase secret key', /\bsb_secret_[A-Za-z0-9_-]{20,}/g],
  ['service_role JWT', /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]*?(?:c2VydmljZV9yb2xl|InNlcnZpY2Vfcm9sZS)[A-Za-z0-9_-]*\.[A-Za-z0-9_-]{10,}/g],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/g],
  ['Telegram bot token', /\b\d{8,10}:AA[0-9A-Za-z_-]{30,}\b/g],
  ['Resend API key', /\bre_[A-Za-z0-9]{8,}_[A-Za-z0-9]{16,}\b/g],
  ['OpenAI-style key', /\bsk-(?:proj-)?[A-Za-z0-9_-]{32,}\b/g],
  ['private key block', /-----BEGIN (?:RSA |EC |OPENSSH |)PRIVATE KEY-----/g],
  ['GitHub token', /\bgh[pousr]_[A-Za-z0-9]{36,}\b/g],
];
const SECRET_SKIP = new Set(['tools/ci/static-checks.cjs']); // this file contains the patterns themselves
function checkSecrets(root) {
  const issues = [];
  const files = walk(root).filter((f) => TEXT_EXT.test(f) || path.basename(f).startsWith('.env'));
  for (const f of files) {
    const r = rel(root, f);
    if (SECRET_SKIP.has(r)) continue;
    if (/^\.env($|\.)/.test(path.basename(f)) && !f.endsWith('.example')) issues.push(`${r} — a real .env file must not be in the repository`);
    const src = fs.readFileSync(f, 'utf8');
    for (const [label, re] of SECRET_RULES) {
      re.lastIndex = 0;
      for (const m of src.matchAll(re)) issues.push(`${r}:${lineOf(src, m.index)} looks like a ${label} (value hidden)`);
    }
  }
  return { name: 'secrets', checked: files.length, issues };
}

// ------------------------------------------------------------------ security
const SEC_RULES = [
  ['eval()', /\beval\s*\(/g],
  ['new Function()', /\bnew\s+Function\s*\(/g],
  ['document.write', /\bdocument\.write(?:ln)?\s*\(/g],
  ['unpinned supabase-js', /supabase-js@2\/\+esm|supabase-js@2['"/]/g],
  ['CDN import without an exact version', /https:\/\/cdn\.jsdelivr\.net\/npm\/(?:@[\w-]+\/)?[\w.-]+(?=[/'"`])(?!@)/g],
  ['moving git branch in a CDN URL', /glTF-Sample-Assets(?:@main|\/main\/)/g],
  ['javascript: URL', /href\s*=\s*["'`]javascript:/gi],
];
function checkSecurity(root) {
  const issues = [];
  const files = [...walk(path.join(root, 'js')).filter((f) => f.endsWith('.js')),
    ...['index.html', 'admin.html', '404.html', 'project.html'].map((f) => path.join(root, f)).filter(fs.existsSync)];
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' ')).replace(/(^|[^:'"`])\/\/[^\n]*/g, (c, p) => p + ' '.repeat(c.length - p.length));
    for (const [label, re] of SEC_RULES) {
      re.lastIndex = 0;
      for (const m of src.matchAll(re)) issues.push(`${rel(root, f)}:${lineOf(src, m.index)} ${label}`);
    }
  }
  // external <script src> in HTML must carry SRI
  for (const f of ['index.html', 'admin.html'].map((x) => path.join(root, x)).filter(fs.existsSync)) {
    const src = fs.readFileSync(f, 'utf8');
    for (const m of src.matchAll(/<script\b[^>]*\bsrc="https:[^"]+"[^>]*>/g)) {
      if (!/\bintegrity="sha(256|384|512)-/.test(m[0])) issues.push(`${rel(root, f)}:${lineOf(src, m.index)} external <script> without integrity (SRI)`);
    }
  }
  return { name: 'security', checked: files.length, issues };
}

// ------------------------------------------------------------------ syntax
function checkSyntax(root) {
  let cp; let os;
  try { cp = require('child_process'); os = require('os'); } catch (_) { return { name: 'syntax', checked: 0, issues: [], skipped: 'child_process unavailable' }; }
  const files = walk(path.join(root, 'js')).filter((f) => f.endsWith('.js'));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'af-syntax-'));
  const issues = [];
  for (const f of files) {
    const copy = path.join(tmp, rel(root, f).replace(/[/\\]/g, '__') + '.mjs');
    fs.copyFileSync(f, copy);
    const r = cp.spawnSync(process.execPath, ['--check', copy], { encoding: 'utf8' });
    if (r.status !== 0) issues.push(`${rel(root, f)}: ${String(r.stderr || '').split('\n').filter(Boolean).slice(0, 4).join(' | ')}`);
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  return { name: 'syntax', checked: files.length, issues };
}

const CHECKS = { imports: checkImports, secrets: checkSecrets, security: checkSecurity, syntax: checkSyntax };
function run(root, args = []) {
  const which = args.length ? args : Object.keys(CHECKS);
  let failed = 0;
  for (const name of which) {
    const fn = CHECKS[name];
    if (!fn) { console.log('unknown check:', name); failed++; continue; }
    const r = fn(root);
    if (r.skipped) { console.log(`- ${r.name}: skipped (${r.skipped})`); continue; }
    console.log(`${r.issues.length ? '✗' : '✓'} ${r.name}: ${r.checked} files, ${r.issues.length} finding(s)`);
    r.issues.forEach((i) => console.log('    ' + i));
    if (r.issues.length) failed++;
  }
  return failed ? 1 : 0;
}

module.exports = { run, checkImports, checkSecrets, checkSecurity, checkSyntax, exportsOf, SECRET_RULES };
if (typeof require !== 'undefined' && require.main === module) {
  process.exitCode = run(path.resolve(__dirname, '..', '..'), process.argv.slice(2));
}
