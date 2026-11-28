import { q, type Rational } from '../domain/rational'

export type TimeInput = string | number | Rational
export type Direction = -1 | 1
export interface Interval { start: Rational; end: Rational }

export function clampTime(time: Rational, {start, end}: Interval): Rational {
  if (time.cmp(start) < 0) return start
  if (time.cmp(end) > 0) return end
  return time
}

/** All frames are measured against the same monotonic start instant. */
export function samplePlayback(
  start: Rational, elapsedMs: number, speed: number, direction: Direction,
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
