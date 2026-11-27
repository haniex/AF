// Playwright config for the Phase 1B smoke test (see vite-smoke.spec.mjs for usage).
// Without AF_URL it builds nothing itself: run `npm run build` first; `npm run preview` is started automatically.
import { defineConfig, devices } from '@playwright/test';

const external = !!process.env.AF_URL;

export default defineConfig({
  testDir: '.',
  testMatch: /vite-smoke\.spec\.mjs$/,
  timeout: 90_000,
  workers: 1,
  reporter: [['list']],
  projects: [{ name: 'chromium (desktop)', use: { ...devices['Desktop Chrome'] } }],
  webServer: external ? undefined : {
    command: 'npm run preview',
    url: 'http://localhost:4173/AF/',
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
