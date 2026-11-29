import { afterEach, describe, expect, it, vi } from 'vitest'
import { appLocale, changeLocale, initializeLocale, resolveLocale, setAppLocale, withAppLocale } from './locale'
import { tr } from './messages'

const manual = 'mathplatform.motion.locale'
const detected = 'mathplatform.motion.locale.detected'

function browser({
  href = 'https://school.example/motion/', languages = ['en-GB'], online = true,
  country = 'KZ' as unknown, readyState = 'complete',
} = {}) {
  function storage() {
    const data = new Map<string, string>()
    return {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: vi.fn((key: string, value: string) => { data.set(key, value) }),
    }
  }
  const window = {
    localStorage: storage(), sessionStorage: storage(),
    location: Object.assign(new URL(href), {reload: vi.fn(), replace: vi.fn()}),
    addEventListener: vi.fn(),
  }
  const document = {title: '', documentElement: {lang: ''}, readyState}
  const fetch = vi.fn(async () => ({ok: true, json: async () => ({country})}))
  vi.stubGlobal('window', window)
  vi.stubGlobal('document', document)
  vi.stubGlobal('navigator', {languages, language: languages[0], onLine: online})
  vi.stubGlobal('fetch', fetch)
  return {window, document, fetch}
}

afterEach(() => {
  vi.unstubAllGlobals()
  setAppLocale('ru')
})

describe('Motion interface language', () => {
  it('uses a valid link override before device and tab preferences, browser languages and location', async () => {
    const {window, fetch} = browser({href: 'https://school.example/motion/?lang=en', languages:['ru-RU']})
    window.localStorage.setItem(manual, 'ru')
    await initializeLocale(true)
    expect(appLocale()).toBe('en')
    expect(window.localStorage.getItem(manual)).toBe('ru')

    window.location.search = '?lang=de'
    window.localStorage.setItem(manual, 'en')
    window.sessionStorage.setItem(manual, 'ru')
    await initializeLocale(true)
    expect(appLocale()).toBe('en')
    window.localStorage.setItem(manual, 'corrupt')
    window.sessionStorage.setItem(manual, 'en')
    await initializeLocale(true)
    expect(appLocale()).toBe('en')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('uses any Russian browser language before a cached result and skips the lookup', async () => {
    const {window, document, fetch} = browser({languages:['de', 'RU-by']})
    window.localStorage.setItem(detected, 'en')
    await initializeLocale(true)
    expect(document.documentElement.lang).toBe('ru')
    expect(document.title).toMatch(/Движение/)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('uses Russian for each former Soviet republic, English elsewhere, with a bounded anonymous request', async () => {
    for (const country of ['RU', 'BY', 'UA', 'MD', 'EE', 'LV', 'LT', 'GE', 'AM', 'AZ', 'KZ', 'KG', 'UZ', 'TJ', 'TM', 'RS']) {
      const {window, document, fetch} = browser({country, languages:['ruin', 'sr-Latn']})
      const expected = country === 'RS' ? 'en' : 'ru'
      await initializeLocale(true)
      expect(appLocale(), country).toBe(expected)
      expect(document.documentElement.lang).toBe(expected)
      expect(window.localStorage.getItem(detected)).toBe(expected)
      expect(window.localStorage.getItem(manual)).toBeNull()
      expect(fetch).toHaveBeenCalledWith('/api/locale', {
        credentials:'omit', cache:'no-store', signal:expect.any(AbortSignal),
      })
    }
  })

  it('opens with a cached result and refreshes it after load without changing the open lesson', async () => {
    const {window, fetch} = browser({country:'CA', readyState:'interactive'})
    window.localStorage.setItem(detected, 'ru')
    await initializeLocale(true)
    expect(appLocale()).toBe('ru')
    expect(fetch).not.toHaveBeenCalled()
    expect(window.addEventListener).toHaveBeenCalledWith('load', expect.any(Function), {once:true})
    window.addEventListener.mock.calls[0][1]()
    await vi.waitFor(() => expect(window.localStorage.getItem(detected)).toBe('en'))
    expect(appLocale()).toBe('ru')
  })

  it('does not contact the service in standalone, file or offline sessions', async () => {
    for (const [cloud, online, href] of [
      [false, true, 'https://school.example/motion/'],
      [true, false, 'https://school.example/motion/'],
      [true, true, 'file:///motion/index.html'],
    ] as const) {
      const {window, document, fetch} = browser({href, online})
      await initializeLocale(cloud)
      expect(document.documentElement.lang).toBe('en')
      expect(document.title).toMatch(/Motion and Work/)
      expect(window.localStorage.getItem(detected)).toBeNull()
      expect(fetch).not.toHaveBeenCalled()
    }
  })

  it('does not persist a guess when the host is missing, times out or returns invalid data', async () => {
    const {window, fetch} = browser()
    for (const country of [null, '', 'ru', 'Russia', ['RU'], 1]) {
      fetch.mockResolvedValueOnce({ok:true, json:async () => ({country})})
      await initializeLocale(true)
      expect(appLocale()).toBe('en')
      expect(window.localStorage.getItem(detected)).toBeNull()
    }
    for (const failure of ['HTTP', 'timeout']) {
      if (failure === 'HTTP') fetch.mockResolvedValueOnce({ok:false, json:async () => ({country:'RU'})})
      else fetch.mockRejectedValueOnce(new DOMException('Timeout', 'TimeoutError'))
      await initializeLocale(true)
      expect(appLocale()).toBe('en')
      expect(window.localStorage.getItem(detected)).toBeNull()
    }
  })

  it('retains a good cached detection through a failed refresh', async () => {
    const onDetected = vi.fn()
    const country = vi.fn(async () => { throw new Error('unavailable') })
    expect(await resolveLocale({preference:null, languages:[], detected:'ru',
      country, afterStart:async () => {}, onDetected})).toBe('ru')
    await vi.waitFor(() => expect(country).toHaveBeenCalledOnce())
    expect(onDetected).not.toHaveBeenCalled()
  })

  it('remembers a manual switch and preserves a deep link including its fragment', () => {
    const href = 'https://school.example/motion/?lesson=track-lap&lang=ru#class'
    const {window} = browser({href})
    changeLocale('en')
    expect(window.localStorage.getItem(manual)).toBe('en')
    expect(window.sessionStorage.getItem(manual)).toBe('en')
    expect(window.location.replace).toHaveBeenCalledWith(href.replace('lang=ru', 'lang=en'))
    expect(window.localStorage.getItem(detected)).toBeNull()
  })

  it('reloads a bare URL and uses lang when a preferred storage value cannot be updated', () => {
    const {window} = browser()
    changeLocale('en')
    expect(window.location.reload).toHaveBeenCalledOnce()
    window.localStorage.setItem(manual, 'ru')
    window.localStorage.setItem.mockImplementation(() => { throw new Error('full') })
    changeLocale('en')
    expect(window.location.replace).toHaveBeenCalledWith(window.location.href + '?lang=en')
  })

  it('restores the viewer language after a canonical calculation, including an error', () => {
    setAppLocale('en')
    expect(withAppLocale('ru', appLocale)).toBe('ru')
    expect(appLocale()).toBe('en')
    expect(() => withAppLocale('ru', () => { throw new Error('invalid lesson') })).toThrow()
    expect(appLocale()).toBe('en')
  })

  it('interpolates repeated and reordered slots without interpreting inserted text', () => {
    expect(tr('{{0}} и {{1}}', '{{1}}, {{0}} ({{1}})', '$&{{1}}', 2)).toBe('$&{{1}} и 2')
    setAppLocale('en')
    expect(tr('{{0}} и {{1}}', '{{1}}, {{0}} ({{1}})', '$&{{1}}', 2)).toBe('2, $&{{1}} (2)')
  })
})
