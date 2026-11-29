import { initializeLocale } from './i18n/locale'

// Catalog metadata and static UI labels use the language selected before these modules load.
void initializeLocale(import.meta.env.VITE_MOTION_CLOUD === 'true').then(() => import('./bootstrap'))

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const scope = import.meta.env.BASE_URL
  void navigator.serviceWorker.register(scope + 'sw.js', { scope, updateViaCache: 'none' })
    .catch(error => console.warn('Motion offline access could not be installed.', error))
}
