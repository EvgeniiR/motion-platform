import { tr } from '../i18n/messages'
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'

/** Keep wide tables keyboard-scrollable and announce the extra columns only when needed. */
export function ScrollableTable({label, children, className}: {
  label: string; children: ReactNode; className: string
}) {
  const region = useRef<HTMLDivElement>(null)
  const [overflows, setOverflows] = useState(false)
  const hint = useId()
  useLayoutEffect(() => {
    const element = region.current
    if (!element) return
    const measure = () => setOverflows(element.scrollWidth > element.clientWidth + 1)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    if (element.firstElementChild) observer.observe(element.firstElementChild)
    return () => observer.disconnect()
  }, [])
  return <>
    {overflows && <p className="wb-table-hint" id={hint}>{tr('↔ Прокрутите таблицу по горизонтали', '↔ Scroll horizontally to see more columns')}</p>}
    <div className={className} ref={region} role="region" aria-label={label} aria-describedby={overflows ? hint : undefined}
      tabIndex={overflows ? 0 : undefined}>{children}</div>
  </>
}
