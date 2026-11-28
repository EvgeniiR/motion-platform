import { applyDisplay, defaultDisplay, DISPLAY_KEY, encodeDisplayPreferences, readDisplayPreferences, type DisplayPreferences } from './preferences'

interface DisplayState extends DisplayPreferences {
  temporary: boolean
}
const initialState: DisplayState = {...defaultDisplay, temporary:false}
let current: DisplayState | undefined
const listeners = new Set<() => void>()

export function serverDisplay(): DisplayState {
  return initialState
}

export function getDisplay(): DisplayState {
  if (current) return current
  const {theme, displaySize:size} = document.documentElement.dataset
  return current = {...readDisplayPreferences(JSON.stringify({version:1, theme, size})), temporary:false}
}

function updateDisplay(preferences: DisplayState): void {
  current = preferences
  applyDisplay(preferences, document.documentElement)
  listeners.forEach(listener => listener())
}

export function setDisplay(patch: Partial<DisplayPreferences>): void {
  const previous = getDisplay()
  let next = {...previous, ...patch, temporary:false}
  try {
    const storage = window.localStorage
    // Merge a change with the other field as last written by a different tab.
    const base = previous.temporary ? previous : readDisplayPreferences(storage.getItem(DISPLAY_KEY))
    next = {...base, ...patch, temporary:false}
    storage.setItem(DISPLAY_KEY, encodeDisplayPreferences(next))
  } catch {
    next.temporary = true
  }
  updateDisplay(next)
}

function onStorage(event: StorageEvent): void {
  if (event.key !== DISPLAY_KEY && event.key !== null) return
  try {
    const storage = window.localStorage
    if (event.storageArea !== storage) return
    // The event can arrive after a later write or after a clear.
    updateDisplay({...readDisplayPreferences(storage.getItem(DISPLAY_KEY)), temporary:false})
  } catch { /* The current tab remains usable if storage is blocked. */ }
}

export function subscribeDisplay(listener: () => void): () => void {
  if (listeners.size === 0) window.addEventListener('storage', onStorage)
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) window.removeEventListener('storage', onStorage)
  }
}
