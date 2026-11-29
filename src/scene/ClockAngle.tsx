import { tr } from '../i18n/messages'
import { smallerClockArc } from '../domain/clock'
import type { Lesson } from '../domain/model'
import { readingScale } from '../timeline/readings'
import { q, type Rational } from '../domain/rational'
import { angle, measure } from './projection'
import './clockAngle.css'

export function measuredHands(lesson: Lesson) {
  const {actors,environment} = lesson.scene
  if (environment !== 'clock') return
  const question = lesson.question
  if (question.kind === 'firstCoincidence') {
    const first = actors.findIndex(a => a.id === question.firstId)
    const second = actors.findIndex(a => a.id === question.secondId)
    if (first !== second && first >= 0 && second >= 0) return {first, second}
  }
  if (actors.length === 2) return {first: 0, second: 1}
  const hours = actors.filter(a => a.glyph === 'hourHand')
  const minutes = actors.filter(a => a.glyph === 'minuteHand')
  if (hours.length === 1 && minutes.length === 1) return {first: actors.indexOf(hours[0]), second: actors.indexOf(minutes[0])}
}

export function clockMeasurement(first: Rational, second: Rational, extent: Rational) {
  return { start: angle(first, extent), sweep: smallerClockArc(first, second, extent) }
}

export function ClockArc({ start, sweep }: ReturnType<typeof clockMeasurement>) {
  const radius = 33
  const radians = sweep.toNumber() * Math.PI / 180
  const x = radius * Math.sin(radians)
  const y = -radius * Math.cos(radians)
  const arc = `M0 ${-radius}A${radius} ${radius} 0 0 ${sweep.cmp(0) < 0 ? 0 : 1} ${x} ${y}`
  return <g transform={`rotate(${start})`} className="mp-clock-arc" aria-hidden="true" pointerEvents="none"
    data-testid="clock-arc" data-sweep={sweep.toString()}>
    {sweep.cmp(0) === 0
      ? <circle cy={-radius} r="6" fill="none" stroke="var(--plate-angle, #385a84)" strokeWidth="2.5"/>
      : <>
        <path d={arc+'L0 0Z'} fill="var(--plate-angle, #6989b4)" fillOpacity=".24"/>
        <path d={arc} fill="none" stroke="var(--plate-paper, #fff9e9)" strokeWidth="4.5"/>
        <path d={arc} fill="none" stroke="var(--plate-angle, #385a84)" strokeWidth="2.5"/>
      </>}
  </g>
}

const angleScale = readingScale(q(180))

export function ClockAngleControl({ enabled, set, sweep, names, playing }: {
  enabled: boolean
  playing?: boolean
  set: (value: boolean) => void
  sweep?: Rational
  names?: string
}) {
  const degrees = sweep?.abs()
  const display = degrees && (playing ? angleScale.live(degrees) : measure(degrees))
  const exact = degrees?.toString()
  const long = display?.startsWith('≈') && exact && exact.length > 17
  return <div className="mp-angle-tools">
    <button type="button" aria-pressed={enabled} onClick={() => set(!enabled)}>
      <svg width="19" height="19" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
        <path d="M17 15H3L14 4m-5 11a6 6 0 0 0-1.8-4.3"/>
      </svg>{tr('Измерить угол', 'Measure angle')}
    </button>
    {enabled && degrees && <div className="mp-angle-reading" data-testid="clock-angle" data-degrees={exact}>
      <span>{tr('Меньший угол', 'Smaller angle')}{names && ' · ' + names}</span>
      {playing ? <strong className="mp-live-angle">{display}°</strong> : long ? <details><summary>{display}°</summary><span>{tr('Точное значение', 'Exact value')} {exact}°</span></details> :
        <strong>{display?.startsWith('≈') ? exact : display}°</strong>}
    </div>}
  </div>
}
