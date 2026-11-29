import { tr } from '../i18n/messages'
import { useMemo, type KeyboardEvent, type PointerEvent } from 'react'
import { q, type Rational } from '../domain/rational'
import { exact } from '../timeline/labels'
import { pausedReading, readingScale } from '../timeline/readings'
import { clampTime, fractionSteps, fromSlider, type Direction, type Interval } from '../timeline/transport'
import type { Axes } from './GraphPaper'

export function GraphTimeControl({axis, intervals, name, time, playing, duration, cueTime, seek, step}: {
  axis:Axes; intervals:readonly {start:string; end:string}[]; name:string; time:Rational; playing:boolean; duration:Rational; cueTime?:string
  seek:(time:Rational) => void; step:(direction:Direction, bounds:Interval) => void
}) {
  const bounds = {start:axis.time.min, end:axis.time.max.cmp(duration) > 0 ? duration : axis.time.max}
  const inside = time.cmp(bounds.start) >= 0 && time.cmp(bounds.end) <= 0
  const scale = useMemo(() => readingScale(duration), [duration])
  const ranges = useMemo(() => intervals.map(span => ({start:q(span.start),end:q(span.end)})), [intervals])
  const snapTimes = useMemo(() => [...axis.time.ticks, ...ranges.flatMap(span => [span.start,span.end]), duration], [axis.time.ticks, ranges, duration])
  const defined = inside && ranges.some(span => time.cmp(span.start) >= 0 && time.cmp(span.end) <= 0)
  const label = (playing ? scale.live(time) : pausedReading(time)) + tr(' мин', ' min')
  // Include the endpoint marks in the touch target. All pointer and cursor
  // positions use the graph's own x transform, including on a rounded axis.
  const left = axis.left - 8, right = axis.x(bounds.end) + 8
  const x = (axis.x(time) - left) / (right - left)
  const valueText = !inside ? tr('Время вне графика · ', 'Time outside the graph · ') + label : defined ? label : label + tr(' · на этот момент график не задан', ' · no graph at this time')

  function point(event:PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    const pxScale = box.width / (right-left)
    const plotX = left + (event.clientX - box.left) / pxScale
    const fraction = Math.max(0, Math.min(1, (plotX-axis.left) / (axis.right-axis.left)))
    const view = {start:axis.time.min, end:axis.time.max}
    const at = fromSlider(fraction * fractionSteps, view)
    // Pointer coordinates are integral CSS pixels on many boards. A tap on a
    // drawn vertex or grid line should select its exact model time.
    let nearest = at, distance = 6
    for (const tick of snapTimes) {
      const dx = Math.abs(axis.x(tick) - plotX) * pxScale
      if (dx < distance) { nearest = tick; distance = dx }
    }
    seek(clampTime(nearest,bounds))
  }
  function keyboard(event:KeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    switch (event.key) {
      case 'ArrowLeft': case 'ArrowDown': step(-1,bounds); break
      case 'ArrowRight': case 'ArrowUp': step(1,bounds); break
      case 'Home': seek(bounds.start); break
      case 'End': seek(bounds.end); break
      default: return
    }
    event.preventDefault()
  }
  return <div className="gm-time-control" role="slider" tabIndex={0}
    aria-label={tr('Время на графике · ', 'Graph time · ') + name} aria-valuemin={bounds.start.toNumber()} aria-valuemax={bounds.end.toNumber()}
    aria-valuenow={clampTime(time,bounds).toNumber()} aria-valuetext={inside && defined && !playing ? exact(time) + tr(' мин', ' min') : valueText}
    style={{left:100 * left/axis.width + '%', right:100 * (1-right/axis.width) + '%'}}
    onKeyDown={keyboard} onPointerDown={event => {
      if (!event.isPrimary || event.button !== 0) return
      event.currentTarget.focus({preventScroll:true})
      event.currentTarget.setPointerCapture(event.pointerId)
      point(event)
    }} onPointerMove={event => {if (event.currentTarget.hasPointerCapture(event.pointerId)) point(event)}}
    onPointerUp={event => {if (event.currentTarget.hasPointerCapture(event.pointerId)) point(event)}}>
    {inside ? <span className="gm-frame" style={{left:x * 100 + '%',top:100 * axis.top / axis.height + '%',bottom:100 * (1-axis.bottom/axis.height) + '%'}}
      data-proof-time={cueTime && time.cmp(cueTime) === 0 ? cueTime : undefined}>
      <span className="gm-frame-label" data-gap={!defined || undefined} data-align={x > .5 ? 'end' : 'start'}>{valueText}</span>
    </span> : <span className="gm-outside">{tr('Время вне графика ·', 'Time outside the graph ·')} {label}</span>}
  </div>
}
