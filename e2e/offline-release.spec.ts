import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, resolve } from 'node:path'
import { test as baseTest, expect, type Page } from '@playwright/test'
import { build } from 'vite'

const dist = resolve('dist')
const types: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml',
}
const rootWorker = `
  self.addEventListener('install', () => self.skipWaiting())
  self.addEventListener('activate', event => event.waitUntil(self.clients.claim()))
  self.addEventListener('fetch', event => {
    if (new URL(event.request.url).pathname === '/stereometry/') {
      event.respondWith(new Response('<h1>Stereometry</h1>', {headers:{'Content-Type':'text/html'}}))
    }
  })
`

interface Site {
  origin: string
  directory: string
  corrupt: boolean
}

const test = baseTest.extend<{ site: Site }>({
  site: async ({}, use) => {
    const site = { origin: '', directory: dist, corrupt: false }
    const server = createServer(async (req, res) => {
      const { pathname } = new URL(req.url!, 'http://localhost')
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('Vary', 'Accept-Encoding')
      if (pathname === '/stereometry/sw.js') {
        res.setHeader('Service-Worker-Allowed', '/')
        res.setHeader('Content-Type', 'text/javascript')
        return res.end(rootWorker)
      }
      if (pathname === '/stereometry/') {
        res.setHeader('Content-Type', 'text/html')
        return res.end('<h1>Stereometry</h1>')
      }
      if (pathname === '/api/auth/me' || pathname === '/motion/api/draft') {
        res.setHeader('Content-Type', 'application/json')
        return res.end('{"private":true}')
      }
      const file = pathname.slice('/motion/'.length) || 'index.html'
      if (pathname.startsWith('/motion/') && /^(index\.html|precache\.json|sw\.js|assets\/[\w./-]+)$/.test(file)) {
        try {
          const bytes = await readFile(join(site.directory, file))
          res.setHeader('Content-Type', types[extname(file)] || 'application/octet-stream')
          return res.end(site.corrupt && file.endsWith('.css') ? '/* mixed deployment */' : bytes)
        } catch { /* The static host returns 404 for unknown files. */ }
      }
      res.writeHead(404, { 'Content-Type': 'text/plain' })
      res.end('Not found')
    })
    await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
    const address = server.address()
    if (typeof address !== 'object' || !address) throw new Error('Expected loopback port')
    site.origin = 'http://127.0.0.1:' + address.port
    try { await use(site) } finally {
      server.closeAllConnections()
      await new Promise<void>(done => server.close(() => done()))
    }
  },
})

const controlled = (page: Page, scriptPath = '/motion/sw.js') =>
  expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.scriptURL))
    .toBe(new URL(scriptPath, page.url()).href)

async function installedFiles(page: Page) {
  return page.evaluate(async () => {
    const names = (await caches.keys()).filter(key => key.startsWith('motion-release:/motion/:'))
    return Promise.all(names.map(async name => ({
      name, files: (await (await caches.open(name)).keys()).map(key => key.url).sort(),
    })))
  })
}

test('one visit installs the shell, local lessons and variant worker beside the root application', async ({ page, context, site }) => {
  const app = site.origin + '/motion/'
  await page.goto(site.origin + '/stereometry/')
  await page.evaluate(async () => {
    await caches.open('stereometry-test')
    await navigator.serviceWorker.register('/stereometry/sw.js', { scope: '/' })
  })
  await controlled(page, '/stereometry/sw.js')
  await page.goto(app)
  await controlled(page)
  const files: { path: string }[] = JSON.parse(await readFile(join(dist, 'precache.json'), 'utf8'))
  const cache = await installedFiles(page)
  expect(cache).toHaveLength(1)
  expect(cache[0].files).toEqual(files.map(file => app + (file.path === 'index.html' ? '' : file.path)).sort())

  for (const path of ['/api/auth/me', '/motion/api/draft']) {
    expect(await page.evaluate(async path => (await fetch(path)).json(), path)).toEqual({ private: true })
  }
  expect((await page.goto(app + 'assets/missing.js'))?.status()).toBe(404)
  await page.goto(app)
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click()
  await page.getByRole('textbox', { name: 'Название версии' }).fill('Offline device lesson')
  await page.getByRole('button', { name: 'Сохранить версию', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.close()
  await context.setOffline(true)

  const offline = await context.newPage()
  await offline.goto(app + '?lesson=tank-valves')
  const preview = offline.getByRole('dialog', { name: 'Предпросмотр урока' })
  await expect(preview.getByRole('heading', { name: 'Наполнение бака с открытым сливом', exact: true })).toBeVisible()
  await preview.getByRole('button', { name: 'Открыть урок', exact: true }).click()
  await expect(offline.getByRole('heading', { name: 'Наполнение бака с открытым сливом', exact: true })).toBeVisible()
  await offline.reload()
  await expect(offline.getByRole('heading', { name: 'Наполнение бака с открытым сливом', exact: true })).toBeVisible()
  await offline.getByRole('button', { name: 'Библиотека', exact: true }).click()
  const library = offline.getByRole('dialog', { name: 'Библиотека' })
  await library.getByRole('button', { name: 'Мои задачи', exact: true }).click()
  await library.getByRole('button', { name: /Offline device lesson/ }).click()
  await library.getByRole('button', { name: 'Открыть урок', exact: true }).click()
  await expect(offline.getByRole('heading', { name: 'Offline device lesson' })).toBeVisible()
  await offline.getByRole('button', { name: 'Варианты задачи', exact: true }).click()
  await expect(offline.locator('[data-variant-number]')).toHaveCount(4, { timeout: 20000 })

  await offline.goto(app + '?copy=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')
  await expect(offline.getByRole('alert')).toContainText('подключ')
  expect(await offline.evaluate(async () =>
    Promise.all(['/motion/api/draft', '/api/auth/me', '/motion/assets/missing.js'].map(path =>
      fetch(path).then(() => 'response', () => 'offline'))))).toEqual(['offline', 'offline', 'offline'])
  expect(await installedFiles(offline)).toEqual(cache)
  expect(await offline.evaluate(() => caches.keys())).toContain('stereometry-test')
  await offline.goto(site.origin + '/stereometry/')
  await controlled(offline, '/stereometry/sw.js')
  await expect(offline.getByRole('heading', { name: 'Stereometry' })).toBeVisible()
})

test('an incomplete upgrade leaves the old tab usable and a verified upgrade activates after it closes', async ({ page, context, site }, info) => {
  test.setTimeout(60000)
  const app = site.origin + '/motion/'
  await page.goto(app)
  await controlled(page)
  const [previous] = await installedFiles(page)
  const next = info.outputPath('next-release')
  await build({
    logLevel: 'error', build: { outDir: next },
    plugins: [{
      name: 'mark-next-release',
      transformIndexHtml: () => [{ tag: 'meta', attrs: { name: 'offline-test-release', content: 'next' } }],
    }],
  })
  site.directory = next
  site.corrupt = true

  const update = () => page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready
    const finished = new Promise<string>(done => {
      registration.addEventListener('updatefound', () => {
        const installing = registration.installing!
        installing.addEventListener('statechange', () => {
          if (['installed', 'redundant'].includes(installing.state)) done(installing.state)
        })
      }, { once: true })
    })
    await registration.update()
    return finished
  })
  expect(await update()).toBe('redundant')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Велосипедисты едут вдогонку', exact: true })).toBeVisible()
  expect(await installedFiles(page)).toContainEqual(previous)
  site.corrupt = false
  expect(await update()).toBe('installed')
  await page.reload()
  await expect(page.locator('meta[name=offline-test-release]')).toHaveCount(0)
  // An outside-scope page can observe the update without keeping the old Motion worker active.
  const observer = await context.newPage()
  await observer.goto(site.origin + '/stereometry/')
  const activation = await observer.evaluateHandle(async app => {
    const worker = (await navigator.serviceWorker.getRegistration(app))?.waiting
    if (!worker) throw new Error('Expected a waiting Motion release')
    return { finished: new Promise<string>(resolve => {
      const check = () => {
        if (worker.state === 'activated' || worker.state === 'redundant') {
          worker.removeEventListener('statechange', check)
          resolve(worker.state)
        }
      }
      worker.addEventListener('statechange', check)
      check()
    }) }
  }, app)
  await context.setOffline(true)
  await page.close()
  expect(await activation.evaluate(result => result.finished)).toBe('activated')
  const reopened = await context.newPage()
  await reopened.goto(app)
  await expect(reopened.locator('meta[name=offline-test-release]')).toHaveAttribute('content', 'next')
  await expect(reopened.getByRole('heading', { name: 'Велосипедисты едут вдогонку', exact: true })).toBeVisible()
  const current = await installedFiles(reopened)
  expect(current).toHaveLength(1)
  expect(current[0].name).not.toBe(previous.name)
})
