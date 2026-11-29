/** Interface language belongs to the viewer's device. */
export type AppLocale = 'ru' | 'en'

const preferenceKey = 'mathplatform.motion.locale'
const detectionKey = 'mathplatform.motion.locale.detected'
const stores = ['localStorage', 'sessionStorage'] as const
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

function validLocale(value: string | null): AppLocale | null {
  return value === 'ru' || value === 'en' ? value : null
}

function readPreference(key: string, store: typeof stores[number]): AppLocale | null {
  try { return validLocale(window[store].getItem(key)) } catch { return null }
}

function manualPreference() {
  return readPreference(preferenceKey, 'localStorage') ?? readPreference(preferenceKey, 'sessionStorage')
}

function writePreference(key: string, store: typeof stores[number], locale: AppLocale) {
  try { window[store].setItem(key, locale) } catch { /* The URL can carry the manual choice. */ }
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
    preference: validLocale(new URL(window.location.href).searchParams.get('lang')) ?? manualPreference(),
    languages: navigator.languages?.length ? navigator.languages : [navigator.language],
    detected: readPreference(detectionKey, 'localStorage'),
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
  document.documentElement.lang = locale
  document.title = locale === 'ru' ? 'Движение и работа — Математическая платформа' : 'Motion and Work — Math Platform'
}

/** All static UI and catalog modules load afresh after the workspace confirms that its work is safe. */
export function changeLocale(locale: AppLocale): void {
  if (locale === current) return
  for (const store of stores) writePreference(preferenceKey, store, locale)
  const url = new URL(window.location.href)
  if (url.searchParams.has('lang') || manualPreference() !== locale) url.searchParams.set('lang', locale)
  if (url.href === window.location.href) window.location.reload()
  else window.location.replace(url.href)
}
