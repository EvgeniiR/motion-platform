import { defineConfig } from '@playwright/test'
import config from './playwright.config'

export default defineConfig({
  testDir: './e2e/account-journey',
  outputDir: './test-results/account-journey',
  workers: 1,
  timeout: 60_000,
  use: {
    ...config.use,
    baseURL: undefined,
    trace: 'off',
    screenshot: 'off',
    video: 'off',
    viewport: { width: 1440, height: 900 },
  },
})
