// =====================================================================
// AF STUDIO — Vite config (Phase 1B).
//
// Principle: Vite bundles ONLY our own ES modules (js/**) of the two
// module pages. Everything the browser requests by name at run time is
// copied into dist byte-for-byte, so behaviour stays as it was without a build:
//   • css/*.css      — same files, same order (the cascade is not touched)
//   • images/**      — portfolio paths are plain strings in js/data/works.js and in the DB
//   • js/boot-watchdog.js, js/legacy-redirect.js — classic (non-module) scripts
//   • 404.html, project.html, .nojekyll, favicons
// Third-party libraries (supabase-js, three.js, GSAP, jsPDF) stay on the CDN,
// pinned as before. Vite keeps https:// imports external.
//
// Public address: https://haniex.github.io/AF/  →  base '/AF/'.
// Override for another sub-path:  AF_BASE=/other/ npm run build
// =====================================================================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.AF_BASE || '/AF/').replace(/\/?$/, '/');

/** Copied into dist as-is (paths relative to the repository root).
 *  Keep in sync with STATIC in tools/ci/verify-dist.cjs (the verifier fails if one is missing). */
const STATIC_COPY = [
  'css',
  'images',
  'js/boot-watchdog.js',
  'js/legacy-redirect.js',
  '404.html',
  'project.html',
  '.nojekyll',
  'favicon.svg',
  'favicon-16x16.png',
  'favicon-32x32.png',
  'apple-touch-icon.png',
];

const CSS_LINK = /<link rel="stylesheet" href="(css\/[\w.-]+\.css)"\s*\/?>/g;
const CSS_MARK = /<!--af-css:(css\/[\w.-]+\.css)-->/g;

/**
 * Build only. Before Vite parses the HTML, local stylesheet links are replaced by markers
 * (so Vite does not merge/re-order them) and the hand-written modulepreload of the
 * unbundled entry is removed (Vite emits its own modulepreload for the real chunks).
 */
function afHtmlPre() {
  return {
    name: 'af-html-pre',
    apply: 'build',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        return html
          .replace(CSS_LINK, (_m, href) => `<!--af-css:${href}-->`)
          .replace(/[ \t]*<link rel="modulepreload" href="js\/main\.js"\s*\/?>\r?\n?/, '');
      },
    },
  };
}

/** Build only. After Vite has processed the HTML the original <link> tags are put back unchanged. */
function afHtmlPost() {
  return {
    name: 'af-html-post',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        return html.replace(CSS_MARK, (_m, href) => `<link rel="stylesheet" href="${href}" />`);
      },
    },
  };
}

/** Build only. Copies STATIC_COPY into dist after the bundle has been written. */
function afCopyStatic() {
  let outDir = '';
  return {
    name: 'af-copy-static',
    apply: 'build',
    configResolved(c) { outDir = path.resolve(c.root, c.build.outDir); },
    writeBundle() {
      for (const rel of STATIC_COPY) {
        const src = path.join(ROOT, rel);
        if (!fs.existsSync(src)) throw new Error(`[af-copy-static] missing ${rel}`);
        const dst = path.join(outDir, rel);
        fs.mkdirSync(path.dirname(dst), { recursive: true });
        fs.cpSync(src, dst, { recursive: true });
      }
    },
  };
}

export default {
  root: ROOT,
  base: BASE,
  appType: 'mpa',        // like GitHub Pages: no index.html fallback for unknown paths
  publicDir: false,      // there is no public/ folder; static files are listed in STATIC_COPY
  plugins: [afHtmlPre(), afHtmlPost(), afCopyStatic()],
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    assetsDir: 'assets',
    assetsInlineLimit: 0, // favicons stay files, no data: URIs
    sourcemap: false,
    chunkSizeWarningLimit: 800, // js/core/i18n.js alone is ~100 KB of dictionaries
    rollupOptions: {
      input: {
        index: path.resolve(ROOT, 'index.html'),
        admin: path.resolve(ROOT, 'admin.html'),
      },
    },
  },
};
