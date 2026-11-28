export type DisplayTheme = 'light' | 'dark'
export type DisplaySize = 'normal' | 'larger' | 'large'
export interface DisplayPreferences {
  theme: DisplayTheme
  size: DisplaySize
}

export const DISPLAY_KEY = 'mathplatform.motion.display'
export const DISPLAY_BOOT_PLACEHOLDER = '<!-- motion-display-boot -->'
export const defaultDisplay: DisplayPreferences = {theme:'light', size:'normal'}
export const displaySizes = {
  normal: {text:100, labels:1, control:44},
  larger: {text:120, labels:1.25, control:50},
  large: {text:140, labels:1.5, control:56},
} as const
const schema = {version:1, defaults:defaultDisplay, themes:['light','dark'], sizes:Object.keys(displaySizes)}

// These two functions also run in the head script and use only their arguments.
function decodePreferences(text: string | null, format: typeof schema): DisplayPreferences {
  try {
    const value = JSON.parse(text ?? 'null')
    if (value?.version === format.version) {
      return {
        theme: format.themes.includes(value.theme) ? value.theme : format.defaults.theme,
        size: format.sizes.includes(value.size) ? value.size : format.defaults.size,
      }
    }
  } catch { /* An unreadable preference uses the normal classroom view. */ }
  return format.defaults
}

export function applyDisplay(value: DisplayPreferences, root: HTMLElement, sizes = displaySizes): void {
  const scale = sizes[value.size]
  root.dataset.theme = value.theme
  root.dataset.displaySize = value.size
  root.style.setProperty('--display-text-size', `${scale.text}%`)
  root.style.setProperty('--display-scale', String(scale.text / 100))
  root.style.setProperty('--display-label-scale', String(scale.labels))
  root.style.setProperty('--display-control-size', `${scale.control}px`)
}

export function readDisplayPreferences(text: string | null): DisplayPreferences {
  return decodePreferences(text, schema)
}

export function encodeDisplayPreferences(value: DisplayPreferences): string {
  return JSON.stringify({version:schema.version, theme:value.theme, size:value.size})
}

export function renderDisplayBoot(): string {
  return `<script>(function(){var raw=null;try{raw=localStorage.getItem(${JSON.stringify(DISPLAY_KEY)})}catch(e){}var view=(${decodePreferences.toString()})(raw,${JSON.stringify(schema)});(${applyDisplay.toString()})(view,document.documentElement,${JSON.stringify(displaySizes)})})()</script>`
}
