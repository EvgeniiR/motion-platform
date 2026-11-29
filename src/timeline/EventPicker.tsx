import { memo, useMemo, useRef } from 'react'
import type { Rational } from '../domain/rational'
import { Glyph } from './Glyph'
import { exact } from './labels'
import type { Direction, Interval } from './transport'

export interface EventGroup {time: Rational; labels: string[]}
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

// Playback can advance every animation frame. The menu changes only when the
// selected event or its relation to the cursor changes.
const Menu = memo(function Menu({visible, group, relation, seek}: {
  visible: EventGroup[]; group: EventGroup; relation: Relation; seek: (time: Rational) => void
}) {
  const disclosure = useRef<HTMLDetailsElement>(null)
  const current = relation === 'Сейчас'
  const eventName = group.labels[0] + (group.labels.length > 1 ? ' +' + (group.labels.length - 1) : '')
  const when = current ? relation : relation + ' · ' + exact(group.time) + ' мин'
  const summary = current && group.labels.length > 1 ? 'События сейчас (' + group.labels.length + ')' : when + ' · ' + eventName
  const full = 'События на шкале. ' + relation + ' · ' + label(group)
  return <details ref={disclosure} className="mt-event-labels">
    <summary aria-label={full} title={full}><i aria-hidden="true"/>{!(current && group.labels.length > 1) && <b>События</b>}<span>{summary}</span><Glyph name="down" /></summary>
    <div className="mt-event-list">{visible.map(event => <button type="button" key={event.time.toString()}
      aria-current={current && event === group ? 'time' : undefined}
      onClick={() => { seek(event.time); if (disclosure.current) disclosure.current.open = false }}>{label(event)}</button>)}</div>
  </details>
})

export function EventPicker({groups, window, time, direction, seek}: {
  groups: EventGroup[]; window: Interval; time: Rational; direction: Direction | null; seek: (time: Rational) => void
}) {
  const visible = useMemo(() => groups.filter(group => group.time.cmp(window.start) >= 0 && group.time.cmp(window.end) <= 0), [groups, window])
  if (!visible.length) return null
  return <Menu visible={visible} {...nearestGroup(visible, time, direction)} seek={seek}/>
}
