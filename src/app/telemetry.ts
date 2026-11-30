type MotionEvent = 'application-opened' | 'scene-edited' | 'solution-prepared' | 'share-created' | 'playback-started'

const enabled = import.meta.env.VITE_MOTION_CLOUD === 'true'
const visitorKey = 'mathplatform.motion.analytics-browser-v1'
// Stereometry's private dashboard marks the operator on the shared origin.
const operatorKey = 'stereometry-analytics-operator-v1'
const browserIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
let day = ''
const sent = new Set<MotionEvent>()

function isOperator(): boolean {
  try {
    return localStorage.getItem(operatorKey) === '1'
  } catch {
    return false
  }
}

function visitorId(): string | null {
  try {
    const stored = localStorage.getItem(visitorKey)
    if (stored && browserIdPattern.test(stored)) return stored
    const id = crypto.randomUUID()
    localStorage.setItem(visitorKey, id)
    return id
  } catch {
    return null
  }
}

/** Only visits and editing activity are sampled once per page and UTC day. */
export function reportTelemetry(event: MotionEvent): void {
  if (!enabled || navigator.webdriver || isOperator()) return
  if (event === 'application-opened' || event === 'scene-edited') {
    const today = new Date().toISOString().slice(0, 10)
    if (day !== today) {
      day = today
      sent.clear()
    }
    if (sent.has(event)) return
    sent.add(event)
  }

  const id = visitorId()
  void fetch('/api/telemetry/motion', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(id === null ? { event } : { event, browserId: id }),
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    keepalive: true,
  }).catch(() => {})
}

/** A tab left open across midnight reports again when used on the next day. */
export function observeVisits(): (() => void) | undefined {
  if (!enabled || navigator.webdriver) return
  const opened = () => {
    if (document.visibilityState === 'visible') reportTelemetry('application-opened')
  }
  opened()
  document.addEventListener('visibilitychange', opened)
  document.addEventListener('pointerdown', opened, { capture: true, passive: true })
  document.addEventListener('keydown', opened, { capture: true, passive: true })
  return () => {
    document.removeEventListener('visibilitychange', opened)
    document.removeEventListener('pointerdown', opened, { capture: true })
    document.removeEventListener('keydown', opened, { capture: true })
  }
}
