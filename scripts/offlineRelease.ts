import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Plugin } from 'vite'

const integrity = (bytes: string | Uint8Array) =>
  'sha256-' + createHash('sha256').update(bytes).digest('base64')

export function offlineRelease(): Plugin {
  let root: string
  return {
    name: 'motion-offline-release',
    apply: 'build',
    enforce: 'post',
    configResolved(config) { root = config.root },
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const files = Object.values(bundle)
          .filter(file => file.fileName.endsWith('.html') || file.fileName.startsWith('assets/'))
          .map(file => ({
            path: file.fileName,
            integrity: integrity(file.type === 'chunk' ? file.code : file.source),
          }))
          .sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0)
        const pages = files.filter(file => file.path.endsWith('.html') && !file.path.startsWith('assets/'))
        if (!pages.some(page => page.path === 'index.html')) this.error('Missing Motion entry document')

        const manifest = JSON.stringify(files)
        const template = readFileSync(resolve(root, 'scripts/offline-worker.js'), 'utf8')
        const release = createHash('sha256').update(manifest).update(template).digest('hex')
        this.emitFile({ type: 'asset', fileName: 'precache.json', source: manifest })
        this.emitFile({
          type: 'asset', fileName: 'sw.js',
          source: template.replace('/* BUILD_CONFIG */', JSON.stringify({
            release, manifestIntegrity: integrity(manifest), pages: pages.map(page => page.path),
          })),
        })
      },
    },
  }
}
