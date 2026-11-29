import { q, Rational } from '../domain/rational'
import { decimalMagnitude } from './chart'

export type TimeInput = string | number | Rational
export type Direction = -1 | 1
export interface Interval { start: Rational; end: Rational }

export function clampTime(time: Rational, {start, end}: Interval): Rational {
  if (time.cmp(start) < 0) return start
  if (time.cmp(end) > 0) return end
  return time
}

/** A whole lesson takes roughly half a minute at the initial pace. One tap
 * advances one second of that playback, in a simple decimal model interval. */
export function classroomIncrement(duration: Rational): Rational {
  const ideal = duration.div(30)
  const {power} = decimalMagnitude(ideal)
  if (ideal.cmp(power.mul(5)) >= 0) return power.mul(5)
  if (ideal.cmp(power.mul(2)) >= 0) return power.mul(2)
  return power
}

/** All frames are measured against the same monotonic start instant. */
export function samplePlayback(
  start: Rational, elapsedMs: number, speed: TimeInput, direction: Direction,
  interval: Interval, repeating: boolean,
): { time: Rational; finished: boolean } {
  const elapsed = q(Math.max(0, Math.round(elapsedMs))).mul(speed).div(1000)
  const time = direction === 1 ? start.add(elapsed) : start.sub(elapsed)
  if (repeating) {
    const length = interval.end.sub(interval.start)
    if (direction === 1) return {time: interval.start.add(time.sub(interval.start).mod(length)), finished: false}
    return {time: interval.end.sub(interval.end.sub(time).mod(length)), finished: false}
  }
  return {time: clampTime(time, interval), finished: direction === 1 ? time.cmp(interval.end) >= 0 : time.cmp(interval.start) <= 0}
}

export function centeredWindow(time: Rational, duration: Rational, zoom: number): Interval {
  const span = duration.div(zoom)
  const start = clampTime(time.sub(span.div(2)), {start: q(0), end: duration.sub(span)})
  return {start, end: start.add(span)}
}

export const fractionSteps = 10000

export function fromSlider(value: number, window: Interval): Rational {
  return window.start.add(window.end.sub(window.start).mul(Math.round(value)).div(fractionSteps))
}

export function toSlider(time: Rational, window: Interval): number {
  return time.sub(window.start).div(window.end.sub(window.start)).toNumber() * fractionSteps
}

/** Endpoints stay visible. Interior labels lie on multiples of a classroom-friendly interval. */
export function rulerTicks(window: Interval, maxIntervals: number): Rational[] {
  const span = window.end.sub(window.start)
  const ideal = span.div(Math.max(1, maxIntervals))
  const {power} = decimalMagnitude(ideal)
  const choices = [1, 2, '5/2', 3, 5, 10]
  const step = power.mul(choices.find(n => power.mul(n).cmp(ideal) >= 0) ?? 10)
  const ticks = [window.start]
  const first = window.start.div(step).floor() + 1n
  for (let tick = step.mul(new Rational(first)); tick.cmp(window.end) < 0; tick = tick.add(step)) {
    if (tick.sub(window.start).cmp(ideal.div(2)) >= 0 && window.end.sub(tick).cmp(ideal.div(2)) >= 0) ticks.push(tick)
  }
  ticks.push(window.end)
  return ticks
}
