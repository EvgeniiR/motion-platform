import { chartScale } from './chart'
import { describe, expect, it } from 'vitest'
import { q } from '../domain/rational'
import { centeredWindow, classroomIncrement, fromSlider, rulerTicks, samplePlayback, toSlider } from './transport'

const interval = {start: q('1/3'), end: q('7/3')}

describe('timeline', () => {
  it('samples a fixed anchor across a dropped frame and a fractional-speed restart', () => {
    const first = samplePlayback(q('1/3'), 720, 2, 1, interval, false)
    expect(first.time.toString()).toBe('133/75')
    const reversed = samplePlayback(first.time, 1440, 1, -1, interval, false)
    expect(reversed.time.toString()).toBe('1/3')
    expect(reversed.finished).toBe(true)
  })

  it('wraps multiple exact A–B periods in either direction', () => {
    expect(samplePlayback(q('1/3'), 8250, 1, 1, interval, true).time.toString()).toBe('7/12')
    expect(samplePlayback(q('7/3'), 8250, 1, -1, interval, true).time.toString()).toBe('25/12')
    expect(samplePlayback(q('7/3'), 2000, 1, -1, interval, true).time.toString()).toBe('7/3')
  })

  it('clamps playback at either end and keeps a zoomed ruler inside the lesson', () => {
    expect(samplePlayback(q(1), 5000, 5, 1, interval, false).time.toString()).toBe('7/3')
    expect(samplePlayback(q(1), 5000, 5, -1, interval, false).time.toString()).toBe('1/3')
    const view = centeredWindow(q(119), q(120), 4)
    expect(view.start.toString()).toBe('90')
    expect(view.end.toString()).toBe('120')
    const position = fromSlider(1250, view)
    expect(position.toString()).toBe('375/4')
    expect(toSlider(position,view)).toBe(1250)
  })
})


it('keeps graph coordinates finite for very small and very large exact readings', () => {
  for (const exponent of [-500, 500]) {
    const sample = q('7e' + exponent)
    const scale = chartScale([sample, sample.mul(-2)])
    const fraction = sample.sub(scale.min).div(scale.max.sub(scale.min)).toNumber()
    expect(fraction).toBeGreaterThan(0)
    expect(fraction).toBeLessThanOrEqual(1)
    expect(scale.ticks.length).toBeLessThanOrEqual(7)
  }
})

it('uses legible round ruler intervals and keeps exact endpoints in fractional zoom windows', () => {
  const full = {start: q(0), end: q(150)}
  expect(rulerTicks(full,5).map(t => t.toString())).toEqual(['0','30','60','90','120','150'])
  expect(rulerTicks(full,3).map(t => t.toString())).toEqual(['0','50','100','150'])
  expect(rulerTicks({start:q('1/3'),end:q('7/3')},4).map(t => t.toString())).toEqual(['1/3','1','3/2','2','7/3'])
})

it.each([
  ['2','1/20',40], ['380','10',38], ['150','5',30], ['1e-500','2e-502',50], ['1e500','2e498',50],
])('scales a %s-minute lesson with exact steps and playback', (minutes, delta, seconds) => {
  const duration = q(minutes)
  const increment = classroomIncrement(duration)
  expect(increment.cmp(delta)).toBe(0)
  const halfway = samplePlayback(q(0), Number(seconds) * 500, increment, 1, {start:q(0), end:duration}, false)
  expect(halfway.finished).toBe(false)
  expect(halfway.time.cmp(duration.div(2))).toBe(0)
})
