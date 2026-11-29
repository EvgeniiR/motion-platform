import { offlineRelease } from './scripts/offlineRelease'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { DISPLAY_BOOT_PLACEHOLDER, renderDisplayBoot } from './src/display/preferences'

const localServer = {
  host: '127.0.0.1',
  port: 4174,
  strictPort: true,
}

export default defineConfig({
  base: '/motion/',
  worker: {format: 'es'},
  plugins: [react(), {
    name: 'motion-display-boot',
    transformIndexHtml: {
      order: 'pre',
      handler: html => html.replace(DISPLAY_BOOT_PLACEHOLDER, renderDisplayBoot()),
    },
  }, offlineRelease()],
  server: localServer,
  preview: localServer,
  test: {
    include: ['src/**/*.test.{ts,tsx}'],
  },
})
