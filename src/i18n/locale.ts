/** Interface language belongs to the viewer's device. */
export type AppLocale = 'ru' | 'en'

const preferenceKey = 'mathplatform.motion.locale'
const detectionKey = 'mathplatform.motion.locale.detected'
const stores = ['localStorage', 'sessionStorage'] as const
const pageTitles = {
  ru: 'Движение и работа — Математическая платформа',
  en: 'Motion and Work — Math Platform',
}
export const LOCALE_BOOT_PLACEHOLDER = '<!-- motion-locale-boot -->'
const russianDefaultCountries = new Set([
  'AM', 'AZ', 'BY', 'EE', 'GE', 'KZ', 'KG', 'LV', 'LT', 'MD', 'RU', 'TJ', 'TM', 'UA', 'UZ',
])

let current: AppLocale = 'ru'

export function appLocale(): AppLocale {
  return current
}

export function setAppLocale(locale: AppLocale) {
  current = locale
}

/** Calculate canonical text for stored identities synchronously, then restore the viewer's language. */
export function withAppLocale<T>(locale: AppLocale, run: () => T): T {
  const previous = current
  current = locale
  try { return run() } finally { current = previous }
}

// The HTML boot script also uses these functions before the workbench modules load.
function readPreference(key: string, sources: readonly (typeof stores)[number][], url?: URL): AppLocale | null {
  function validLocale(value: string | null | undefined): value is AppLocale {
    return value === 'ru' || value === 'en'
  }
  const requested = url?.searchParams.get('lang')
  if (validLocale(requested)) return requested
  for (const store of sources) {
    try {
      const value = window[store].getItem(key)
      if (validLocale(value)) return value
    } catch { /* Try the next store. */ }
  }
  return null
}

function writePreference(key: string, store: typeof stores[number], locale: AppLocale) {
  try { window[store].setItem(key, locale) } catch { /* The URL can carry the manual choice. */ }
}

function applyLocaleMetadata(locale: AppLocale, titles: typeof pageTitles) {
  document.documentElement.lang = locale
  document.title = titles[locale]
}

export function renderLocaleBoot(): string {
  return `<script>(function(){
    const locale = (${readPreference.toString()})(${JSON.stringify(preferenceKey)}, ${JSON.stringify(stores)}, new URL(window.location.href));
    if (locale) (${applyLocaleMetadata.toString()})(locale, ${JSON.stringify(pageTitles)});
  })()</script>`
}

/** A previous country result opens immediately. Refresh it for the next visit only. */
export async function resolveLocale(options: {
  preference: AppLocale | null
  languages: readonly string[]
  detected: AppLocale | null
  country: () => Promise<string | null>
  onDetected: (locale: AppLocale) => void
  afterStart: () => Promise<void>
}): Promise<AppLocale> {
  if (options.preference) return options.preference
  if (options.languages.some(language => /^ru(?:-|$)/i.test(language))) return 'ru'

  async function detect(): Promise<AppLocale | null> {
    try {
      const country = await options.country()
      if (typeof country !== 'string' || !/^[A-Z]{2}$/.test(country)) return null
      const locale = russianDefaultCountries.has(country) ? 'ru' : 'en'
      options.onDetected(locale)
      return locale
    } catch {
      return null
    }
  }
  if (options.detected) {
    void options.afterStart().then(detect).catch(() => { /* Keep the last successful lookup. */ })
    return options.detected
  }
  return (await detect()) ?? 'en'
}

export async function initializeLocale(cloudEnabled: boolean): Promise<void> {
  const locale = await resolveLocale({
    preference: readPreference(preferenceKey, stores, new URL(window.location.href)),
    languages: navigator.languages?.length ? navigator.languages : [navigator.language],
    detected: readPreference(detectionKey, ['localStorage']),
    afterStart: () => document.readyState === 'complete' ? Promise.resolve() :
      new Promise(resolve => window.addEventListener('load', () => resolve(), { once: true })),
    onDetected: value => writePreference(detectionKey, 'localStorage', value),
    country: async () => {
      if (!cloudEnabled || !navigator.onLine || !/^https?:$/.test(window.location.protocol)) return null
      const response = await fetch('/api/locale', {
        credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(1500),
      })
      if (!response.ok) return null
      const result: unknown = await response.json()
      return result && typeof result === 'object' && 'country' in result && typeof result.country === 'string'
        ? result.country : null
    },
  })
  setAppLocale(locale)
  applyLocaleMetadata(locale, pageTitles)
}

/** A different language reloads the static UI and catalog after the workspace checks its draft. */
export function changeLocale(locale: AppLocale): void {
  for (const store of stores) writePreference(preferenceKey, store, locale)
  const url = new URL(window.location.href)
  const requested = url.searchParams.get('lang')
  if (requested !== locale && (requested !== null || readPreference(preferenceKey, stores) !== locale)) {
    url.searchParams.set('lang', locale)
  }
  if (locale === current) {
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url.href)
  } else if (url.href === window.location.href) window.location.reload()
  else window.location.replace(url.href)
}
