// =====================================================================
// AF STUDIO — mobile E2E check (Playwright). Run on YOUR computer:
//   npm i -D @playwright/test && npx playwright install chromium webkit
//   AF_URL=https://haniex.github.io/AF-STUDIO/ AF_EMAIL=you@mail AF_PASSWORD=... \
//     npx playwright test -c tests/mobile/playwright.config.mjs
// Without AF_EMAIL / AF_PASSWORD only the sign-in screen is checked.
// Nothing is created or sent: no AI requests, no uploads, no messages.
// Report: tests/mobile/report.json + screenshots in tests/mobile/shots/
// =====================================================================
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const BASE = (process.env.AF_URL || 'https://haniex.github.io/AF-STUDIO/').replace(/\/?$/, '/');
const EMAIL = process.env.AF_EMAIL || ''; const PASSWORD = process.env.AF_PASSWORD || '';
const WIDTHS = [320, 360, 375, 390, 414, 430, 768];
const ROUTES = ['/overview', '/recent', '/portfolio', '/services', '/ai', '/builder', '/calculator', '/lab', '/projects', '/files',
  '/messages', '/favorites', '/moodboard', '/notifications', '/settings'];
const OUT = path.join(path.dirname(new URL(import.meta.url).pathname), 'shots');
const report = [];
fs.mkdirSync(OUT, { recursive: true });

/** Measures the page: horizontal overflow + visible tap targets smaller than 44 px. */
async function measure(page) {
  return page.evaluate(() => {
    const vw = window.innerWidth;
    const doc = document.scrollingElement || document.documentElement;
    const overflow = doc.scrollWidth - vw;
    const wide = [...document.querySelectorAll('body *')].filter((el) => {
      const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
      if (!r.width || cs.position === 'fixed' || cs.visibility === 'hidden') return false;
      let p = el.parentElement; // inside an intentional horizontal scroller → fine
      while (p) { const o = getComputedStyle(p).overflowX; if (o === 'auto' || o === 'scroll' || o === 'hidden' || o === 'clip') return false; p = p.parentElement; }
      return r.right > vw + 1 || r.left < -1;
    }).slice(0, 8).map((el) => `${el.tagName.toLowerCase()}.${[...el.classList].join('.')}`);
    const small = [...document.querySelectorAll('a[href], button, [role="button"], input, select, textarea, label.af-switch, label.sc-switch')]
      .filter((el) => { const r = el.getBoundingClientRect(); return r.width && r.height && getComputedStyle(el).visibility !== 'hidden' && (r.width < 44 || r.height < 44) && !el.closest('.ax-lights'); })
      .slice(0, 12).map((el) => { const r = el.getBoundingClientRect(); return `${el.tagName.toLowerCase()}.${[...el.classList].slice(0, 2).join('.')} ${Math.round(r.width)}×${Math.round(r.height)}`; });
    return { overflow, wide, small };
  });
}

/** Phase 1A: collects JS errors, console errors and failed / 4xx-5xx requests of a page. */
function watch(page) {
  const out = { pageErrors: [], consoleErrors: [], failedRequests: [] };
  page.on('pageerror', (e) => out.pageErrors.push(String(e.message || e).slice(0, 300)));
  page.on('console', (m) => { if (m.type() === 'error') out.consoleErrors.push(m.text().slice(0, 300)); });
  page.on('requestfailed', (r) => out.failedRequests.push(`${r.failure()?.errorText || 'failed'} ${r.url().split('?')[0]}`));
  page.on('response', (r) => { if (r.status() >= 400) out.failedRequests.push(`${r.status()} ${r.url().split('?')[0]}`); });
  // never record tokens: only the path without the query string is kept
  out.take = () => { const snap = { pageErrors: [...out.pageErrors], consoleErrors: [...out.consoleErrors], failedRequests: [...out.failedRequests] }; out.pageErrors.length = 0; out.consoleErrors.length = 0; out.failedRequests.length = 0; return snap; };
  return out;
}

for (const w of WIDTHS) {
  test.describe(`width ${w}px`, () => {
    test.use({ viewport: { width: w, height: w >= 768 ? 1024 : 844 }, isMobile: w < 768, hasTouch: true, deviceScaleFactor: 2 });

    test('sign-in screen', async ({ page }) => {
      const errs = watch(page);
      await page.goto(BASE + 'index.html');
      await page.waitForSelector('.pub-hero, #af-app:not([hidden])', { timeout: 20000 });
      const m = await measure(page);
      const e = errs.take();
      report.push({ w, route: 'access', ...m, ...e });
      await page.screenshot({ path: path.join(OUT, `${w}-access.png`), fullPage: true });
      expect(m.overflow, 'horizontal overflow on sign-in').toBeLessThanOrEqual(1);
      expect.soft(e.pageErrors, 'JavaScript errors on the public page').toEqual([]);
    });

    test('platform routes', async ({ page }) => {
      test.skip(!EMAIL || !PASSWORD, 'set AF_EMAIL and AF_PASSWORD to check the signed-in platform');
      const errs = watch(page);
      await page.goto(BASE + 'index.html');
      await page.click('.pub-signin'); await page.waitForSelector('.acc-sheet:not([hidden]) #email');
      await page.fill('#email', EMAIL); await page.fill('#password', PASSWORD);
      await page.click('.acc-form [type=submit]');
      await page.waitForSelector('#af-app:not([hidden]) .af-tabbar', { timeout: 30000 });
      for (const r of ROUTES) {
        await page.goto(BASE + 'index.html#' + r);
        await page.waitForTimeout(1600); // lazy view + data
        const m = await measure(page);
        const e = errs.take();
        report.push({ w, route: r, ...m, ...e });
        expect.soft(e.pageErrors, `JavaScript errors on ${r}`).toEqual([]);
        expect.soft(e.failedRequests.filter((x) => /\/(js|css)\//.test(x)), `missing modules / styles on ${r}`).toEqual([]);
        await page.screenshot({ path: path.join(OUT, `${w}${r.replace(/\//g, '-')}.png`) });
        expect.soft(m.overflow, `horizontal overflow on ${r}`).toBeLessThanOrEqual(1);
      }
      // drawer, account sheet, settings center, AF AI composer focus
      await page.goto(BASE + 'index.html#/overview'); await page.waitForTimeout(800);
      await page.click('.af-tabbar [data-open-nav]');
      await expect(page.locator('body')).toHaveClass(/af-nav-open/);
      await page.click('.af-side__user'); await page.waitForTimeout(300);
      await page.screenshot({ path: path.join(OUT, `${w}-account-sheet.png`) });
      await page.click('[data-am="settings"]'); await page.waitForSelector('.sc-modal.is-open');
      const sm = await measure(page); report.push({ w, route: 'settings-center', ...sm });
      await page.screenshot({ path: path.join(OUT, `${w}-settings.png`) });
      await page.keyboard.press('Escape');
      await page.goto(BASE + 'index.html#/ai'); await page.waitForSelector('.ax textarea');
      await page.focus('.ax textarea');
      await page.screenshot({ path: path.join(OUT, `${w}-ai-composer.png`) });
    });
  });
}

test.describe('desktop regression', () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test('public page has no mobile tab bar on desktop', async ({ page }) => {
    await page.goto(BASE + 'index.html');
    await page.waitForSelector('.pub-hero, #af-app:not([hidden])', { timeout: 20000 });
    await page.screenshot({ path: path.join(OUT, `1440-access.png`) });
    const m = await measure(page); report.push({ w: 1440, route: 'access', ...m });
    expect(await page.locator('.af-tabbar').isVisible().catch(() => false)).toBe(false);
  });
});

test.afterAll(() => fs.writeFileSync(path.join(path.dirname(OUT), 'report.json'), JSON.stringify(report, null, 2)));
