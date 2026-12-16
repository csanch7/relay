import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  outputDir: '../output/playwright',
  timeout: 90_000,
  forbidOnly: Boolean(process.env.CI),
  workers: process.env.CI ? 1 : undefined,
  use: { trace: 'retain-on-failure' },
  projects: [
    {
      name: 'backend',
      testMatch: ['**/backend.spec.ts', '**/rate-limits.spec.ts'],
    },
    {
      name: 'frontend',
      testMatch: '**/frontend.spec.ts',
      use: { browserName: 'chromium' },
    },
  ],
})
