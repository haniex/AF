// =====================================================================
// AF STUDIO — Phase 1B smoke test of the Vite build at the sub-path /AF/ (Playwright).
//
// Against the local production build (starts `npm run preview` itself):
//   npm run build && npx playwright install chromium && npm run test:smoke
// Against the dev server (start `npm run dev` in another terminal first):
//   AF_URL=http://localhost:5173/AF/ npm run test:smoke
// Against GitHub Pages (after the Pages source has been switched):
//   AF_URL=https://haniex.github.io/AF/ npm run test:smoke
//
// Optional accounts (test accounts only; nothing is created, sent or uploaded):
//   AF_EMAIL / AF_PASSWORD               — client account → every platform route, session restore, 3D Lab
//   AF_ADMIN_EMAIL / AF_ADMIN_PASSWORD   — admin account  → every AF Admin route
// Report: tests/e2e/report.json (per check: pageErrors, consoleErrors, failedRequests — URLs without query).
// =====================================================================
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const BASE = (process.env.AF_URL || 'http://localhost:4173/AF/').replace(/\/?$/, '/');
const ORIGIN = new URL(BASE).origin;
const ON_PAGES = /\.github\.io$/.test(new URL(BASE).hostname);
const EMAIL = process.env.AF_EMAIL || ''; const PASSWORD = process.env.AF_PASSWORD || '';
const ADMIN_EMAIL = process.env.AF_ADMIN_EMAIL || ''; const ADMIN_PASSWORD = process.env.AF_ADMIN_PASSWORD || '';

const ROUTES = ['/overview', '/recent', '/portfolio', '/services', '/ai', '/builder', '/calculator', '/lab', '/projects', '/files',
  '/messages', '/favorites', '/moodboard', '/notifications', '/settings'];
const ADMIN_ROUTES = ['/dashboard', '/projects', '/messages', '/users', '/content/portfolio_items', '/content/before_after',
  '/content/lab_models', '/content/services', '/content/pricing_categories', '/content/pricing_factors', '/content/reviews',
  '/content/kb_articles', '/ai', '/audit'];
const CSS = ['tokens', 'base', 'components', 'shell', 'pages', 'settings', 'ai', 'public', 'mobile'];

const report = [];
const OUT = path.join(path.dirname(new URL(import.meta.url).pathname), 'report.json');

/** Collects JS errors, console errors and failed / 4xx-5xx requests. Query strings are dropped (tokens). */
function watch(page) {
  const out = { pageErrors: [], consoleErrors: [], failedRequests: [], loaded: [] };
  page.on('pageerror', (e) => out.pageErrors.push(String(e.message || e).slice(0, 300)));
  page.on('console', (m) => { if (m.type() === 'error') out.consoleErrors.push(m.text().slice(0, 300)); });
  page.on('requestfailed', (r) => { const f = r.failure()?.errorText || 'failed'; if (!/ERR_ABORTED|NS_BINDING_ABORTED|cancelled/i.test(f)) out.failedRequests.push(`${f} ${r.url().split('?')[0]}`); });
  page.on('response', (r) => {
    const u = r.url().split('?')[0];
    if (r.status() >= 400) out.failedRequests.push(`${r.status()} ${u}`);
    else out.loaded.push(u);
  });
  out.take = (name) => {
    const snap = { check: name, pageErrors: [...out.pageErrors], consoleErrors: [...out.consoleErrors], failedRequests: [...out.failedRequests] };
    report.push(snap);
    out.pageErrors.length = 0; out.consoleErrors.length = 0; out.failedRequests.length = 0;
    return snap;
  };
  return out;
}
/** Own files (the site itself) that failed — must always be empty. */
const ownFailures = (snap) => snap.failedRequests.filter((x) => x.includes(ORIGIN + new URL(BASE).pathname));

async function signIn(page, email, password) {
  await page.goto(BASE + 'index.html');
  await page.click('.pub-signin');
  await page.waitForSelector('.acc-sheet:not([hidden]) #email');
  await page.fill('#email', email); await page.fill('#password', password);
  await page.click('.acc-form [type=submit]');
  await page.waitForSelector('#af-app:not([hidden]) .af-shell', { state: 'attached', timeout: 30000 });
}

test.describe.configure({ mode: 'serial' });

test('public entry /AF/ loads: bundle, 9 stylesheets in order, no errors', async ({ page }) => {
  const w = watch(page);
  await page.goto(BASE);
  await page.waitForSelector('.pub-hero, #af-app:not([hidden])', { timeout: 20000 });
  await expect(page.locator('#af-boot')).toHaveCount(0, { timeout: 5000 });
  const sheets = await page.evaluate(() => [...document.styleSheets].map((s) => s.href || '').filter((h) => /\/css\/[\w-]+\.css$/.test(h)).map((h) => h.split('/').pop().replace('.css', '')));
  expect(sheets, 'stylesheets and their order').toEqual(CSS);
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bg, 'CSS applied (body background)').not.toBe('rgba(0, 0, 0, 0)');
  const s = w.take('public /AF/');
  expect(ownFailures(s), 'missing own files (wrong base?)').toEqual([]);
  expect(s.pageErrors, 'JavaScript errors').toEqual([]);
  expect(w.loaded.some((u) => u.startsWith(BASE + 'assets/') && u.endsWith('.js')), 'bundled chunk loaded from /AF/assets/').toBe(true);
  expect(w.loaded.some((u) => u.includes('@supabase/supabase-js@2.119.2')), 'supabase-js loaded from CDN').toBe(true);
});

test('index.html: every hash route without a session shows AF Access and keeps the route', async ({ page }) => {
  const w = watch(page);
  for (const r of ROUTES) {
    await page.goto('about:blank'); // force a full page load (a hash-only change would not reboot the app)
    await page.goto(BASE + 'index.html#' + r);
    await page.waitForSelector('.pub-hero, #af-app:not([hidden])', { timeout: 20000 });
    const back = await page.evaluate(() => sessionStorage.getItem('af.returnTo'));
    expect.soft(back, `returnTo for ${r}`).toBe('#' + r);
    const s = w.take('guest ' + r);
    expect.soft(s.pageErrors, `JavaScript errors on ${r}`).toEqual([]);
    expect.soft(ownFailures(s), `missing own files on ${r}`).toEqual([]);
  }
});

test('legacy project.html?id= redirects into the platform', async ({ page }) => {
  const w = watch(page);
  await page.goto(BASE + 'project.html?id=aurora');
  await page.waitForURL(/index\.html#\/portfolio\/aurora$/, { timeout: 15000 });
  expect(page.url().startsWith(BASE), 'stays under the base').toBe(true);
  expect(w.take('project.html').pageErrors).toEqual([]);
});

test('admin.html without a session goes back to index.html', async ({ page }) => {
  const w = watch(page);
  await page.goto(BASE + 'admin.html');
  await page.waitForURL(/\/index\.html/, { timeout: 20000 });
  expect(page.url().startsWith(BASE), 'stays under the base').toBe(true);
  const s = w.take('admin guest');
  expect(s.pageErrors).toEqual([]);
  expect(ownFailures(s)).toEqual([]);
});

test('GitHub Pages: unknown path → 404.html → index.html#/…', async ({ page }) => {
  test.skip(!ON_PAGES, '404 fallback exists only on GitHub Pages');
  await page.goto(BASE + 'studio');
  await page.waitForURL(/index\.html#\/overview$/, { timeout: 15000 });
  await page.goto(BASE + 'admin');
  await page.waitForURL(/admin\.html/, { timeout: 15000 });
});

test('client account: all routes, session restore, 3D Lab (three.js)', async ({ page }) => {
  test.skip(!EMAIL || !PASSWORD, 'set AF_EMAIL and AF_PASSWORD (test client account)');
  test.setTimeout(240_000);
  const w = watch(page);
  await signIn(page, EMAIL, PASSWORD);
  w.take('sign-in');
  for (const r of ROUTES) {
    await page.goto(BASE + 'index.html#' + r);
    await page.waitForTimeout(1600); // lazy view + data
    await expect.soft(page.locator('#af-app')).toBeVisible();
    const html = await page.locator('#af-view').innerHTML().catch(() => '');
    expect.soft(html.trim().length, `view ${r} rendered`).toBeGreaterThan(0);
    const s = w.take('client ' + r);
    expect.soft(s.pageErrors, `JavaScript errors on ${r}`).toEqual([]);
    expect.soft(ownFailures(s), `missing chunks on ${r}`).toEqual([]);
  }
  // session restore after a full reload (Supabase Auth, PKCE, storage)
  await page.goto(BASE + 'index.html#/overview');
  await page.reload();
  await page.waitForSelector('#af-app:not([hidden]) .af-shell', { state: 'attached', timeout: 30000 });
  expect(w.take('session restore').pageErrors).toEqual([]);
  // 3D Lab: three.js r170 from the CDN + a canvas
  await page.goto(BASE + 'index.html#/lab');
  await page.waitForSelector('.lab-stage canvas', { state: 'attached', timeout: 60000 });
  expect(w.loaded.some((u) => u.includes('three@0.170.0')), 'three.js r170 loaded').toBe(true);
  const s = w.take('lab');
  expect(s.pageErrors, 'JavaScript errors in 3D Lab').toEqual([]);
});

test('admin account: AF Admin routes', async ({ page }) => {
  test.skip(!ADMIN_EMAIL || !ADMIN_PASSWORD, 'set AF_ADMIN_EMAIL and AF_ADMIN_PASSWORD (admin account)');
  test.setTimeout(240_000);
  const w = watch(page);
  await signIn(page, ADMIN_EMAIL, ADMIN_PASSWORD);
  w.take('admin sign-in');
  for (const r of ADMIN_ROUTES) {
    await page.goto(BASE + 'admin.html#' + r);
    await page.waitForSelector('#af-app:not([hidden]) .af-shell', { state: 'attached', timeout: 30000 });
    await page.waitForTimeout(1200);
    const s = w.take('admin ' + r);
    expect.soft(s.pageErrors, `JavaScript errors on admin ${r}`).toEqual([]);
    expect.soft(ownFailures(s), `missing chunks on admin ${r}`).toEqual([]);
  }
});

test.afterAll(() => fs.writeFileSync(OUT, JSON.stringify({ base: BASE, at: new Date().toISOString(), report }, null, 2)));
