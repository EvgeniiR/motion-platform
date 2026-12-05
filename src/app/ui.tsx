import { tr } from '../i18n/messages'
import { useId, useLayoutEffect, useRef, type ReactNode } from 'react'

const paths = {
  library: 'M3 5h4v15H3z M10 5h4v15h-4z M16 5l4-1 3 15-4 1z',
  account: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2',
  arrowRight: 'M4 12h15m-6-6 6 6-6 6',
  chevron: 'M6 9l6 6 6-6',
  save: 'M4 4h13l3 3v13H4z M8 4v6h8V4 M8 20v-6h8v6',
  sliders: 'M3 6h5m4 0h9M3 12h11m4 0h3M3 18h3m4 0h11 M8 3v6m6 0v6M6 15v6',
  expand: 'M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5',
  collapse: 'M9 4v5H4m16 0h-5V4M4 15h5v5m6 0v-5h5',
  landscape: 'M3 17l5-7 4 5 3-4 6 8H3z M16 5h.01',
  diagram: 'M3 17h18M6 14v6m6-6v6m6-6v6 M5 7h14m-3-3 3 3-3 3',
  statement: 'M5 3h11l3 3v15H5z M8 9h8M8 13h8M8 17h5',
  print: 'M6 7V3h12v4 M6 17H3V7h18v10h-3 M6 13h12v8H6z M17 10h1',
  graph: 'M3 3v17h18M6 15l4-6 4 3 6-8',
  table: 'M3 4h18v16H3z M3 9h18M3 14h18M10 4v16',
  notes: 'M3 20l4-1L20 6l-3-3L4 16z M14 6l4 4',
  close: 'M6 6l12 12M6 18 18 6',
  plus: 'M12 4v16M4 12h16', trash: 'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  check: 'M4 12l5 5L20 6', edit: 'M4 16L16 4l4 4L8 20H4z M13 7l4 4',
  layers: 'M3 8l9-5 9 5-9 5z M3 12l9 5 9-5 M3 16l9 5 9-5',
  compass: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M16 8l-3 6-5 2 3-6z',
  bulb: 'M9 17v-2a7 7 0 1 1 6 0v2z M9 20h6', undo: 'M8 5L3 10l5 5M4 10h10a6 6 0 0 1 0 12',
  file: 'M5 3h10l4 4v14H5zM14 3v5h5',
} as const

export function Icon({ name, size = 18 }: { name: keyof typeof paths; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" aria-hidden="true"><path d={paths[name]} /></svg>
}

export function Brand() {
  return <div className="wb-brand" aria-label="Math Platform">
    <svg width="36" height="36" viewBox="0 0 36 36" fill="none" aria-hidden="true">
      <rect x="1" y="1" width="34" height="34" rx="9" fill="currentColor" />
      <path d="M7 25l7-14 5 9 4-8 6 13" stroke="var(--on-accent)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
    </svg><span>Math Platform</span>
  </div>
}

export function Dialog({ title, onClose, children, wide = false, className = '' }: {
  title: string; onClose: () => void; children: ReactNode; wide?: boolean; className?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useLayoutEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return <dialog className={['wb-dialog',wide ? 'wb-dialog-wide' : '',className].filter(Boolean).join(' ')} ref={ref} aria-labelledby={id}
    onCancel={e => {
      e.preventDefault()
      e.stopPropagation()
      onClose()
    }}>
    <div className="wb-dialog-title"><h2 id={id}>{title}</h2><button type="button" className="wb-icon" onClick={onClose} aria-label={tr('Закрыть', 'Close')}><Icon name="close" /></button></div>
    {children}
  </dialog>
}
