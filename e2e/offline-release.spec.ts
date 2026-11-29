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
  interceptedAssets: number
  holdStylesheet?: Promise<void>
}

const test = baseTest.extend<{ site: Site }>({
  site: async ({}, use) => {
    const site: Site = { origin: '', directory: dist, corrupt: false, interceptedAssets: 0 }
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
          if (site.holdStylesheet && file.endsWith('.css')) {
            site.interceptedAssets++
            await site.holdStylesheet
          }
          if (site.corrupt && file.endsWith('.css')) {
            site.interceptedAssets++
            return res.end('/* mixed deployment */')
          }
          return res.end(bytes)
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
  await offline.goto(app)
  await offline.getByRole('banner').getByRole('button', { name: 'Вид', exact: true }).click()
  await offline.getByRole('radio', { name: 'English', exact: true }).click()
  await expect(offline.getByRole('banner').getByRole('button', { name: 'View', exact: true })).toBeVisible()
  await expect(offline).toHaveURL(app)
  await offline.reload()
  await expect(offline.getByRole('banner').getByRole('button', { name: 'View', exact: true })).toBeVisible()
  await expect(offline).toHaveTitle(/Motion and Work/)
  await offline.goto(site.origin + '/stereometry/')
  await controlled(offline, '/stereometry/sw.js')
  await expect(offline.getByRole('heading', { name: 'Stereometry' })).toBeVisible()
})

async function buildRelease(directory: string, title: string, broken = false) {
  await build({
    logLevel: 'error', build: { outDir: directory },
    plugins: [{
      name: 'mark-next-release',
      transformIndexHtml: () => [{ tag: 'meta', attrs: { name: 'offline-test-release', content: title } }],
      transform(code, id) {
        if (!id.endsWith('/src/bootstrap.tsx')) return
        const startup = broken ? 'throw new Error("Motion startup failed")'
          : 'document.documentElement.dataset.offlineTestRuntime = ' + JSON.stringify(title)
        return code + '\n' + startup
      },
    }],
  })
}

const lesson = (page: Page) => page.getByRole('heading', { name: 'Велосипедисты едут вдогонку', exact: true })
const marker = (page: Page) => page.locator('meta[name=offline-test-release]')

test('a new tab falls back during a mixed deployment and opens the verified update at the next startup', async ({ page, context, site }, info) => {
  test.setTimeout(60000)
  const app = site.origin + '/motion/'
  await page.goto(app)
  await controlled(page)
  const openLessonStarted = await page.evaluate(() => performance.timeOrigin)
  const [previous] = await installedFiles(page)
  const next = info.outputPath('next-release')
  await buildRelease(next, 'next')
  site.directory = next
  site.corrupt = true

  const failed = await context.newPage()
  await failed.goto(app)
  await expect(lesson(failed)).toBeVisible()
  await expect(marker(failed)).toHaveCount(0)
  expect(site.interceptedAssets).toBeGreaterThan(0)
  expect(await installedFiles(page)).toContainEqual(previous)
  await context.setOffline(true)
  await failed.reload()
  await expect(lesson(failed)).toBeVisible()
  await failed.close()

  await context.setOffline(false)
  site.corrupt = false
  let resumeDownload!: () => void
  site.holdStylesheet = new Promise(resolve => { resumeDownload = resolve })
  const slow = await context.newPage()
  try {
    await slow.goto(app)
    await expect(lesson(slow)).toBeVisible()
    await expect(marker(slow)).toHaveCount(0)
  } finally {
    site.holdStylesheet = undefined
    resumeDownload()
  }
  await expect.poll(() => page.evaluate(async () =>
    (await navigator.serviceWorker.getRegistration())?.waiting?.state)).toBe('installed')

  // The existing lesson keeps running while a separate tab opens the new release.
  const updated = await context.newPage()
  await updated.goto(app)
  await expect(marker(updated)).toHaveAttribute('content', 'next')
  await expect(lesson(updated)).toBeVisible()
  await expect(updated.locator('html')).toHaveAttribute('data-offline-test-runtime', 'next')
  await expect(marker(page)).toHaveCount(0)
  await expect(marker(slow)).toHaveCount(0)
  await expect(lesson(page)).toBeVisible()
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(openLessonStarted)

  await context.setOffline(true)
  await page.close()
  await slow.close()
  await updated.close()
  const reopened = await context.newPage()
  await reopened.goto(app)
  await expect(marker(reopened)).toHaveAttribute('content', 'next')
  await expect(lesson(reopened)).toBeVisible()
  expect(await installedFiles(reopened)).toContainEqual(previous)
})

test('a release that passes integrity but crashes on startup reopens the original lesson offline', async ({ page, context, site }, info) => {
  test.setTimeout(60000)
  const app = site.origin + '/motion/'
  await page.goto(app)
  await controlled(page)

  const broken = info.outputPath('broken-release')
  await buildRelease(broken, 'broken', true)
  site.directory = broken
  await page.evaluate(async () => { await (await navigator.serviceWorker.ready).update() })
  await expect.poll(() => page.evaluate(async () =>
    (await navigator.serviceWorker.getRegistration())?.waiting?.state)).toBe('installed')

  await context.setOffline(true)
  await page.close()
  const reopened = await context.newPage()
  const errors: string[] = []
  reopened.on('pageerror', error => errors.push(error.message))
  const direct = app + '?lesson=tank-valves&lang=ru#class'
  await reopened.goto(direct, { waitUntil: 'commit' })
  const handout = reopened.getByRole('dialog', { name: 'Предпросмотр урока' })
  await expect(handout).toBeVisible()
  await expect(reopened).toHaveURL(direct)
  expect(errors).toContain('Motion startup failed')
  await expect(marker(reopened)).toHaveCount(0)

  const fresh = await context.newPage()
  fresh.on('pageerror', error => errors.push(error.message))
  await fresh.goto(app)
  await expect(lesson(fresh)).toBeVisible()
  expect(errors).toEqual(['Motion startup failed'])

  const fixed = info.outputPath('fixed-release')
  await buildRelease(fixed, 'fixed')
  site.directory = fixed
  await context.setOffline(false)
  await fresh.reload()
  await expect(marker(fresh)).toHaveAttribute('content', 'fixed')
  await expect(lesson(fresh)).toBeVisible()
})
