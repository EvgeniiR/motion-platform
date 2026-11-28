import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['server/**/*.test.ts'],
    hookTimeout: 20_000,
    testTimeout: 15_000,
  },
})
