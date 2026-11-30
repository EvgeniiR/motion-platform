import { tr } from '../i18n/messages'
import { memo, useMemo, useRef, type ReactNode } from 'react'
import type { Rational } from '../domain/rational'
import type { ProofMoment } from '../solver/evidence'
import { Glyph } from './Glyph'
import { sceneTimeReading, type SceneTimeUnit } from './labels'
import type { Direction, Interval } from './transport'

export interface EventGroup {
  time: Rational
  labels: string[]
  origins?: Map<string,string>
  moment?: ProofMoment
}
const relations = {
  now: () => tr('Сейчас', 'Now'),
  next: () => tr('Далее', 'Next'),
  previous: () => tr('Ранее', 'Previous'),
  first: () => tr('Первое', 'First'),
  last: () => tr('Последнее', 'Last'),
}
type Relation = keyof typeof relations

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
  if (next?.time.cmp(time) === 0) return {group:next, relation:'now'}
  if (direction === -1) return previous
    ? {group:previous, relation:'previous'} : {group:next, relation:'first'}
  return next ? {group:next, relation:'next'} : {group:previous, relation:'last'}
}

function label(group: EventGroup, timeUnit: SceneTimeUnit) { return sceneTimeReading(group.time, timeUnit) + ' · ' + group.labels.join(', ') }

// The open list need not redraw for each animation frame.
const Menu = memo(function Menu({visible, later, group, relation, select, choice, timeUnit}: {
  visible: EventGroup[]; later: EventGroup[]; group?: EventGroup; relation?: Relation
  select: (group: EventGroup) => void; choice?: ReactNode; timeUnit: SceneTimeUnit
}) {
  const disclosure = useRef<HTMLDetailsElement>(null)
  const current = relation === 'now'
  const relationText = relation && relations[relation]()
  const simultaneous = current && group && group.labels.length > 1
  const when = group && (current ? relationText : relationText + ' · ' + sceneTimeReading(group.time, timeUnit))
  const summary = simultaneous ? tr('События сейчас ({{0}})', 'Current events ({{0}})', group.labels.length) : group
    ? when + ' · ' + group.labels[0] + (group.labels.length > 1 ? ' +' + (group.labels.length - 1) : '') : ''
  const full = group ? tr('События на шкале. ', 'Timeline events. ') + relationText + ' · ' + label(group, timeUnit) : tr('События на шкале', 'Timeline events')
  function row(event: EventGroup) {
    const description = event.labels.map(text => [text,event.origins?.get(text)].filter(Boolean).join(' — ')).join('. ')
    return <button type="button" key={event.time.toString()} aria-label={label(event, timeUnit)} aria-description={description}
      aria-current={current && event === group ? 'time' : undefined}
      onClick={() => { select(event); if (disclosure.current) disclosure.current.open = false }}>
      {event.origins?.size ? <><strong>{sceneTimeReading(event.time, timeUnit)}</strong>{event.labels.map(text =>
        <span className="mt-event-entry" key={text}>{text} <small>{event.origins?.get(text)}</small></span>)}</> : label(event, timeUnit)}
    </button>
  }
  return <details ref={disclosure} className="mt-event-labels">
    <summary aria-label={full} title={full}><i aria-hidden="true"/>{!simultaneous && <b>{tr('События', 'Events')}</b>}<span>{summary}</span><Glyph name="down" /></summary>
    <div className="mt-event-list">{choice}{visible.map(row)}
      {later.length > 0 && <><p>{tr('Выберите событие за пределами шкалы, чтобы продлить её.', 'Select an event beyond the timeline to extend it.')}</p>{later.map(row)}</>}
    </div>
  </details>
})

export function EventPicker({groups, window, time, duration, direction, select, choice, timeUnit = 'min'}: {
  groups: EventGroup[]; window: Interval; time: Rational; duration: Rational; direction: Direction | null
  select: (group: EventGroup) => void; choice?: ReactNode; timeUnit?: SceneTimeUnit
}) {
  const visible = useMemo(() => groups.filter(group => group.time.cmp(window.start) >= 0 && group.time.cmp(window.end) <= 0), [groups, window])
  const later = useMemo(() => groups.filter(group => group.moment && group.time.cmp(duration) > 0), [duration, groups])
  if (!visible.length && !later.length && !choice) return null
  const nearest = visible.length ? nearestGroup(visible, time, direction) : undefined
  return <Menu visible={visible} later={later} {...nearest} select={select} choice={choice} timeUnit={timeUnit}/>
}
