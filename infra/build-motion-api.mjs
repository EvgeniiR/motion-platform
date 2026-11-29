import { access } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

const root = fileURLToPath(new URL('../', import.meta.url))
const [, , checkout, output] = process.argv
const hostRoot = resolve(checkout ?? join(root, '../3d-platform'))
const hostServer = join(hostRoot, 'server')
const outDir = resolve(output ?? join(root, 'dist-api'))

try {
  await access(join(hostServer, 'db/pgDatabase.ts'))
} catch {
  throw new Error('Pass the path to a compatible 3d-platform checkout as the first argument.')
}

await build({
  root,
  configFile: false,
  envFile: false,
  resolve: { alias: { '@math-platform/server': hostServer } },
  build: {
    ssr: join(root, 'infra/motion-api.ts'),
    target: 'node24',
    outDir,
    emptyOutDir: false,
    rollupOptions: {
      external: ['@fastify/cookie', 'fastify', 'pg'],
      output: { entryFileNames: 'motion-api.mjs', inlineDynamicImports: true },
    },
  },
})
