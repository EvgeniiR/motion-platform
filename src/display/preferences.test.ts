import { afterEach, describe, expect, it, vi } from 'vitest'
import { applyDisplay, DISPLAY_KEY, encodeDisplayPreferences, readDisplayPreferences, renderDisplayBoot } from './preferences'
import type { DisplayPreferences } from './preferences'

function root() {
  const properties = new Map<string,string>()
  const dataset = {} as DOMStringMap
  const element = { dataset, style:{setProperty: (key:string,value:string) => properties.set(key,value)} } as unknown as HTMLElement
  return {element, properties, dataset}
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

describe('device display preferences', () => {
  it.each([
    null,
    'not JSON',
    '{"version":1,"theme":"dark","size":"larger"}',
    '{"version":1,"theme":"light","size":"large"}',
    '{"version":1,"theme":"future","size":"large"}',
    '{"version":2,"theme":"dark","size":"large"}',
  ])('restores attributes and sizes before React with the same code used at runtime (%s)', raw => {
    const browser = root()
    const normal = root()
    const markup = renderDisplayBoot()
    const start = new Function('localStorage','document',markup.slice(8,-9))
    start({getItem: (key: string) => { expect(key).toBe(DISPLAY_KEY); return raw }}, {documentElement:browser.element})
    applyDisplay(readDisplayPreferences(raw), normal.element)
    expect(browser.dataset).toEqual(normal.dataset)
    expect(browser.properties).toEqual(normal.properties)
  })

  it('defaults to light and ordinary size if local storage is blocked at startup', () => {
    const browser = root()
    const markup = renderDisplayBoot()
    const start = new Function('localStorage','document',markup.slice(8,-9))
    start({getItem: () => {throw new Error('blocked')}}, {documentElement:browser.element})
    expect(browser.dataset).toEqual({theme:'light',displaySize:'normal'})
  })

  it('uses temporary preferences when writes are blocked, and saves only its own preference key', async () => {
    const browser = root()
    applyDisplay({theme:'light',size:'normal'}, browser.element)
    vi.stubGlobal('document',{documentElement:browser.element})
    let blocked = true
    const writes = new Map<string,string>()
    vi.stubGlobal('window',{localStorage:{
      getItem: (key: string) => writes.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (blocked) throw new Error('blocked')
        writes.set(key,value)
      },
    }})
    const store = await import('./displayStore')
    store.setDisplay({size:'large'})
    expect(store.getDisplay()).toEqual({theme:'light',size:'large',temporary:true})
    expect(browser.properties.get('--display-control-size')).toBe('56px')
    expect(writes.size).toBe(0)
    blocked = false
    store.setDisplay({theme:'dark'})
    expect(store.getDisplay()).toEqual({theme:'dark',size:'large',temporary:false})
    expect([...writes.keys()]).toEqual([DISPLAY_KEY])
    expect(readDisplayPreferences(writes.get(DISPLAY_KEY)!)).toEqual({theme:'dark',size:'large'})
  })

  it('resolves a new browser storage write and merges changes to separate fields', async () => {
    const browser = root()
    vi.stubGlobal('document',{documentElement:browser.element})
    let raw: string|null = null
    let changed: ((event: StorageEvent) => void) | undefined
    const storage = {getItem: () => raw, setItem: (_key: string, next: string) => {raw=next}}
    vi.stubGlobal('window',{
      localStorage:storage,
      addEventListener: (_name: string, callback: (event: StorageEvent) => void) => {changed=callback},
      removeEventListener: () => {changed=undefined},
    })
    const store = await import('./displayStore')
    const listener = vi.fn()
    const unsubscribe = store.subscribeDisplay(listener)
    raw = encodeDisplayPreferences({theme:'dark',size:'normal'})
    changed?.({key:DISPLAY_KEY,storageArea:storage} as unknown as StorageEvent)
    expect(listener).toHaveBeenCalledTimes(1)
    expect(browser.dataset.theme).toBe('dark')
    const later: DisplayPreferences = {theme:'light',size:'normal'}
    raw = encodeDisplayPreferences(later) // Another tab writes before the storage event arrives.
    store.setDisplay({size:'larger'})
    expect(readDisplayPreferences(raw)).toEqual({theme:'light',size:'larger'})
    unsubscribe()
    expect(changed).toBeUndefined()
  })
})
