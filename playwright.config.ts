import { existsSync } from 'node:fs'
import { defineConfig } from '@playwright/test'

const port = process.env.MOTION_E2E_PORT ?? '4174'
const baseURL = `http://127.0.0.1:${port}/motion/`
const cloud = process.env.MOTION_E2E_CLOUD === '1'
const systemChrome = '/usr/bin/google-chrome'
const executablePath =
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
  (existsSync(systemChrome) ? systemChrome : undefined)

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.ts',
  testIgnore: '**/account-journey/**',
  use: {
    baseURL,
    locale: 'ru-RU',
    launchOptions: { executablePath },
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `npm run dev -- --port ${port}`,
    url: baseURL,
    env: cloud ? { VITE_MOTION_CLOUD: 'true' } : {},
    reuseExistingServer: !process.env.CI && !cloud,
  },
})
