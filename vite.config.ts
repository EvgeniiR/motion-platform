import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

const localServer = {
  host: '127.0.0.1',
  port: 4174,
  strictPort: true,
}

export default defineConfig({
  base: '/motion/',
  plugins: [react()],
  server: localServer,
  preview: localServer,
  test: {
    include: ['src/**/*.test.{ts,tsx}'],
  },
})
