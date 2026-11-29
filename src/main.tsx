import { initializeLocale } from './i18n/locale'

const startup = (window as Window & { motionStartup?: Promise<void> }).motionStartup

// Catalog metadata and static UI labels use the language selected before these modules load.
async function start() {
  await startup
  await initializeLocale(import.meta.env.VITE_MOTION_CLOUD === 'true')
  await import('./bootstrap')
}

void start().catch(reportError)

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const scope = import.meta.env.BASE_URL
  void navigator.serviceWorker.register(scope + 'sw.js', { scope, updateViaCache: 'none' })
    .catch(error => console.warn('Motion offline access could not be installed.', error))
  if (!startup) {
    const workerURL = new URL(scope + 'sw.js', location.href).href
    window.addEventListener('motion:started', () => {
      function confirm() {
        const controller = navigator.serviceWorker.controller
        if (controller?.scriptURL !== workerURL) return
        controller.postMessage({ type: 'motion-network-started', entry: import.meta.url })
        navigator.serviceWorker.removeEventListener('controllerchange', confirm)
      }
      navigator.serviceWorker.addEventListener('controllerchange', confirm)
      confirm()
    }, { once: true })
  }
}
