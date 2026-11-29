import { memo, useMemo, useRef, type ReactNode } from 'react'
import type { Rational } from '../domain/rational'
import type { ProofMoment } from '../solver/evidence'
import { Glyph } from './Glyph'
import { exact } from './labels'
import type { Direction, Interval } from './transport'

export interface EventGroup {
  time: Rational
  labels: string[]
  origins?: Map<string,string>
  moment?: ProofMoment
}
type Relation = 'Сейчас' | 'Далее' | 'Ранее' | 'Первое' | 'Последнее'

function nearestGroup(groups: EventGroup[], time: Rational, direction: Direction | null): {group: EventGroup; relation: Relation} {
  // Find the first event at or after the exact cursor on the visible ruler.
  let lo = 0, hi = groups.length
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2)
    if (groups[mid].time.cmp(time) < 0) lo = mid + 1
    else hi = mid
  }
  const next = groups[lo]
  const previous = groups[lo - 1]
  if (next?.time.cmp(time) === 0) return {group:next, relation:'Сейчас'}
  if (direction === -1) return previous
    ? {group:previous, relation:'Ранее'} : {group:next, relation:'Первое'}
  return next ? {group:next, relation:'Далее'} : {group:previous, relation:'Последнее'}
}

function label(group: EventGroup) { return exact(group.time) + ' мин · ' + group.labels.join(', ') }

// The open list need not redraw for each animation frame.
const Menu = memo(function Menu({visible, later, group, relation, select, choice}: {
  visible: EventGroup[]; later: EventGroup[]; group?: EventGroup; relation?: Relation
  select: (group: EventGroup) => void; choice?: ReactNode
}) {
  const disclosure = useRef<HTMLDetailsElement>(null)
  const current = relation === 'Сейчас'
  const simultaneous = current && group && group.labels.length > 1
  const when = group && (current ? relation : relation + ' · ' + exact(group.time) + ' мин')
  const summary = simultaneous ? 'События сейчас (' + group.labels.length + ')' : group
    ? when + ' · ' + group.labels[0] + (group.labels.length > 1 ? ' +' + (group.labels.length - 1) : '') : ''
  const full = group ? 'События на шкале. ' + relation + ' · ' + label(group) : 'События на шкале'
  function row(event: EventGroup) {
    const description = event.labels.map(text => [text,event.origins?.get(text)].filter(Boolean).join(' — ')).join('. ')
    return <button type="button" key={event.time.toString()} aria-label={label(event)} aria-description={description}
      aria-current={current && event === group ? 'time' : undefined}
      onClick={() => { select(event); if (disclosure.current) disclosure.current.open = false }}>
      {event.origins?.size ? <><strong>{exact(event.time)} мин</strong>{event.labels.map(text =>
        <span className="mt-event-entry" key={text}>{text} <small>{event.origins?.get(text)}</small></span>)}</> : label(event)}
    </button>
  }
  return <details ref={disclosure} className="mt-event-labels">
    <summary aria-label={full} title={full}><i aria-hidden="true"/>{!simultaneous && <b>События</b>}<span>{summary}</span><Glyph name="down" /></summary>
    <div className="mt-event-list">{choice}{visible.map(row)}
      {later.length > 0 && <><p>За пределами шкалы · при выборе шкала продлится</p>{later.map(row)}</>}
    </div>
  </details>
})

export function EventPicker({groups, window, time, duration, direction, select, choice}: {
  groups: EventGroup[]; window: Interval; time: Rational; duration: Rational; direction: Direction | null
  select: (group: EventGroup) => void; choice?: ReactNode
}) {
  const visible = useMemo(() => groups.filter(group => group.time.cmp(window.start) >= 0 && group.time.cmp(window.end) <= 0), [groups, window])
  const later = useMemo(() => groups.filter(group => group.moment && group.time.cmp(duration) > 0), [duration, groups])
  if (!visible.length && !later.length && !choice) return null
  const nearest = visible.length ? nearestGroup(visible, time, direction) : undefined
  return <Menu visible={visible} later={later} {...nearest} select={select} choice={choice}/>
}
