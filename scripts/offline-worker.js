// The build pins this worker to the exact public files of one Motion release.
const config = /* BUILD_CONFIG */
const base = self.registration.scope
const cachePrefix = 'motion-release:' + new URL(base).pathname + ':'
const stateCache = 'motion-offline-state:' + new URL(base).pathname
const stateURL = key => new URL('.offline/' + key, base).href
const releaseCache = release => cachePrefix + release
const validRelease = release => typeof release === 'string' && /^[a-f0-9]{64}$/.test(release)
const startupParameter = '__motion_startup'
const updateBudget = 1500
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
  const upgradingLegacy = !(await readState('latest')) && (await releaseNames()).length > 0
  // addAll commits the complete set together, including chunks the first page never requested.
  const cache = await caches.open(releaseCache(config.release))
  await cache.addAll(requests)
  // A waiting worker can publish its complete build for the active worker to serve.
  const state = await caches.open(stateCache)
  await state.put(stateURL('staged/' + config.release), new Response())
  await state.put(stateURL('latest'), new Response(config.release))
  // The original worker cannot select a waiting build. Take over once on migration;
  // the existing lesson can keep using the original build's immutable assets.
  if (upgradingLegacy) await self.skipWaiting()
}

self.addEventListener('install', event => {
  event.waitUntil(installRelease())
})

const cacheMatch = (name, url) => caches.match(url, { cacheName: name, ignoreVary: true })
const readState = key => cacheMatch(stateCache, stateURL(key))
const releaseNames = async () => (await caches.keys()).filter(name => name.startsWith(cachePrefix)).reverse()

async function savedPages(key) {
  const candidates = await Promise.all((await releaseNames()).map(async name => {
    const release = name.slice(cachePrefix.length)
    const response = await cacheMatch(name, key)
    if (!validRelease(release) || !response) return
    const [ready, failure] = await Promise.all([readState('ready/' + release), readState('failed/' + release)])
    const failed = failure && Number(await failure.text()) > Date.now()
    return { release, response, ready: Boolean(ready), failed }
  }))
  return candidates.filter(Boolean).sort((a, b) => Number(b.ready) - Number(a.ready))
}

async function latestRelease() {
  const latest = await readState('latest')
  return latest ? latest.text() : config.release
}

async function removeRetiredReleases() {
  const names = await releaseNames()
  const position = names.indexOf(releaseCache(config.release))
  // A concurrent installer can have already opened a newer cache.
  const older = position < 0 ? [] : names.slice(position + 1)
  const keep = new Set([config.release, await latestRelease()])
  const fallback = (await savedPages(base)).find(page => !keep.has(page.release) && !page.failed)
  if (fallback) keep.add(fallback.release)
  const state = await caches.open(stateCache)
  await Promise.all(older.map(async name => {
    const release = name.slice(cachePrefix.length)
    if (keep.has(release)) return
    await caches.delete(name)
    await state.delete(stateURL('staged/' + release))
    await state.delete(stateURL('ready/' + release))
    await state.delete(stateURL('failed/' + release))
  }))
}

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    if (!(await self.clients.matchAll({ type: 'window' })).length) await removeRetiredReleases()
    await self.clients.claim()
  })())
})

// This monitor is injected by the active worker so it is available even if the candidate's
// entry script is missing or crashes. It runs in the document, before application code.
function monitorStartup({ release, fallback, checkForUpdate, startupParameter, updateBudget }) {
  const address = new URL(location.href)
  if (address.searchParams.has(startupParameter)) {
    address.searchParams.delete(startupParameter)
    history.replaceState(history.state, '', address)
  }
  const listeners = new AbortController()
  const options = { signal: listeners.signal }
  const controller = navigator.serviceWorker.controller
  const report = type => controller?.postMessage({ type, release })
  window.motionStartup = Promise.resolve()
  function openVersion(value) {
    const target = new URL(address)
    target.searchParams.set(startupParameter, value)
    location.replace(target)
  }
  if (checkForUpdate && controller && navigator.onLine) {
    window.motionStartup = new Promise(resolve => {
      let port
      let pending = true
      function stop() {
        pending = false
        clearTimeout(deadline)
        port?.close()
      }
      function start() {
        stop()
        resolve()
      }
      const deadline = setTimeout(start, updateBudget)
      async function update() {
        // Call update from the window. Browsers can defer self-updates from a worker
        // at precisely the point when its first navigation has no attached client yet.
        const registration = await navigator.serviceWorker.getRegistration()
        if (!registration) return start()
        await registration.update()
        const installing = registration.installing
        if (installing && pending) {
          await new Promise(resolve => {
            function check() {
              if (installing.state === 'parsed' || installing.state === 'installing') return
              installing.removeEventListener('statechange', check)
              resolve()
            }
            installing.addEventListener('statechange', check)
            check()
          })
        }
        if (!pending || options.signal.aborted) return
        const channel = new MessageChannel()
        port = channel.port1
        port.onmessage = ({ data }) => {
          if (pending && data && !options.signal.aborted) {
            openVersion(data)
            stop()
          } else start()
        }
        controller.postMessage({ type: 'motion-check-startup', release }, [channel.port2])
      }
      void update().catch(start)
    })
  }
  let timeout
  function finish() {
    clearTimeout(timeout)
    listeners.abort()
  }
  function recover() {
    finish()
    report('motion-startup-failed')
    openVersion(release + '.' + fallback)
  }
  window.addEventListener('motion:started', () => {
    finish()
    report('motion-started')
  }, options)
  if (!fallback) return
  window.addEventListener('error', event => {
    if (event.target === window || event.target instanceof HTMLScriptElement) recover()
  }, { ...options, capture: true })
  timeout = setTimeout(recover, 8000)
}

self.addEventListener('message', event => {
  const { type, release, entry } = event.data ?? {}
  if (event.source?.type !== 'window') return
  const source = new URL(event.source.url)
  const key = pages.get(source.origin + source.pathname)
  if (!key) return
  // The first network document starts before a worker can inject the monitor.
  if (type === 'motion-network-started' && typeof entry === 'string' && entry.startsWith(base + 'assets/')) {
    event.waitUntil((async () => {
      if (!(await cacheMatch(releaseCache(config.release), entry))) return
      const state = await caches.open(stateCache)
      await state.put(stateURL('ready/' + config.release), new Response())
    })())
    return
  }
  if (!validRelease(release)) return
  if (type === 'motion-check-startup' && event.ports[0]) {
    event.waitUntil((async () => {
      const latest = await latestRelease()
      const eligible = latest !== release && (await savedPages(key))
        .some(page => page.release === latest && !page.failed)
      event.ports[0].postMessage(eligible ? latest : null)
    })())
    return
  }
  if (type !== 'motion-started' && type !== 'motion-startup-failed') return
  event.waitUntil((async () => {
    if (!(await cacheMatch(releaseCache(release), key))) return
    const state = await caches.open(stateCache)
    if (type === 'motion-started') {
      await state.put(stateURL('ready/' + release), new Response())
    } else {
      // A transient launch problem can be retried. A different build is eligible immediately.
      await state.put(stateURL('failed/' + release), new Response(String(Date.now() + 5 * 60_000)))
    }
  })())
})

async function navigate(request, url, key) {
  const [requested, fallbackRelease] = (url.searchParams.get(startupParameter) ?? '').split('.')
  const recovering = validRelease(requested) && validRelease(fallbackRelease) && requested !== fallbackRelease
  const [latest, candidates] = await Promise.all([latestRelease(), savedPages(key)])
  const usable = candidates.filter(page => !page.failed && (!recovering || page.release !== requested))
  const preferred = recovering ? fallbackRelease : validRelease(requested) ? requested : latest
  const selected = usable.find(page => page.release === preferred) ?? usable[0] ?? candidates[0]
  if (!selected) return fetch(request)
  const fallback = !recovering && usable.find(page => page.release !== selected.release)
  // Legacy bundles do not defer their mount while the window checks for an update.
  const checkForUpdate = !validRelease(requested) && Boolean(await readState('staged/' + selected.release))
  const launch = { release: selected.release, fallback: fallback?.release, checkForUpdate, startupParameter, updateBudget }
  const script = '<script>(' + monitorStartup.toString() + ')(' + JSON.stringify(launch) + ')</script>'
  const content = await selected.response.text()
  const head = /<head(?:\s[^>]*)?>/i
  const html = head.test(content) ? content.replace(head, opening => opening + script) : script + content
  const headers = new Headers(selected.response.headers)
  for (const header of ['Content-Length', 'Content-Encoding', 'ETag', 'Last-Modified']) headers.delete(header)
  headers.set('Referrer-Policy', 'no-referrer')
  return new Response(html, { headers })
}

async function asset(request) {
  const current = releaseCache(config.release)
  const own = await cacheMatch(current, request.url)
  if (own) return own
  for (const name of await releaseNames()) {
    if (name === current) continue
    const saved = await cacheMatch(name, request.url)
    if (saved) return saved
  }
  return fetch(request)
}

self.addEventListener('fetch', event => {
  const { request } = event
  if (request.method !== 'GET' || request.headers.has('range')) return
  const url = new URL(request.url)
  if (!url.href.startsWith(base)) return

  // Lesson, share and account parameters are interpreted by the app at the original address.
  const key = request.mode === 'navigate' && pages.get(url.origin + url.pathname)
  if (key) event.respondWith(navigate(request, url, key))
  else if (!url.search && url.href.startsWith(base + 'assets/')) event.respondWith(asset(request))
})
