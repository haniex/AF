// Playwright config for the AF STUDIO mobile check (see mobile.spec.mjs for usage).
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: /mobile\.spec\.mjs$/,
  timeout: 120_000,
  workers: 1,
  reporter: [['list']],
  projects: [
    { name: 'chromium (Android)', use: { ...devices['Pixel 7'], viewport: undefined } },
    { name: 'webkit (iPhone)', use: { ...devices['iPhone 14'], viewport: undefined } },
  ],
});
