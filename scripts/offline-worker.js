// The build pins this worker to the exact public files of one Motion release.
const config = /* BUILD_CONFIG */
const base = self.registration.scope
const cachePrefix = 'motion-release:' + new URL(base).pathname + ':'
const cacheName = cachePrefix + config.release
const pages = new Map()
for (const path of config.pages) {
  // Directory indexes can redirect to their directory when requested by filename.
  const publicURL = new URL(path.replace(/(^|\/)index\.html$/, '$1'), base).href
  pages.set(new URL(path, base).href, publicURL)
  pages.set(publicURL, publicURL)
}

async function installRelease() {
  const options = { cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' }
  const manifest = await fetch(new URL('precache.json', base), { ...options, integrity: config.manifestIntegrity })
  if (!manifest.ok) throw new Error('Motion release manifest unavailable')
  const files = await manifest.json()
  const requests = files.map(({ path, integrity }) => {
    const url = new URL(path, base).href
    return new Request(pages.get(url) || url, { ...options, integrity })
  })
  // addAll commits the complete set together, including chunks the first page never requested.
  const cache = await caches.open(cacheName)
  await cache.addAll(requests)
}

self.addEventListener('install', event => {
  event.waitUntil(installRelease())
})

// Browser activation waits until tabs using the previous Motion release close.
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys()
    await Promise.all(names.filter(name => name.startsWith(cachePrefix) && name !== cacheName)
      .map(name => caches.delete(name)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', event => {
  const { request } = event
  if (request.method !== 'GET' || request.headers.has('range')) return
  const url = new URL(request.url)
  if (!url.href.startsWith(base)) return

  // Lesson, share and account parameters are interpreted by the app at the original address.
  // The cache contains only the public, parameter-free shell installed above.
  const key = request.mode === 'navigate' && pages.get(url.origin + url.pathname)
    || (!url.search && url.href.startsWith(base + 'assets/') && url.href)
  if (key) event.respondWith(caches.match(key, { cacheName, ignoreVary: true })
    .then(response => response || fetch(request)))
})
