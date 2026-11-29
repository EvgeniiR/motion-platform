import { q, type Rational } from '../domain/rational'
import { sceneUnits } from '../domain/units'
import { reader, type Problem, Unproved } from './facts'
import { netRate, premises } from './intervals'

interface WorkInterval {
  start: Rational
  end: Rational
  initial: Rational
  perMinute: Rational
}
export type WorkTotal = readonly WorkInterval[]

// Individually free rates can cancel in the joint rate. A symbolic stage
// boundary or a free total cannot justify extending the measured line.
export function provedWorkTotal(problem: Problem): WorkTotal | undefined {
  const {scene} = problem
  if (scene.environment !== 'work' || scene.independentStocks) return
  try {
    const proof = premises(problem, {order:'prefix'})
    const duration = q(scene.duration)
    let initial = reader(problem)(scene.initialStock ?? '0', sceneUnits(scene).quantity).exact()
    const segments: WorkInterval[] = []
    for (const interval of proof.intervals) {
      if (interval.start.cmp(duration) >= 0) break
      const rate = netRate(interval)
      if (rate.terms.size) break
      const end = interval.end && interval.end.cmp(duration) < 0 ? interval.end : duration
      const perMinute = rate.constant.div(proof.period)
      segments.push({start:interval.start, end, initial, perMinute})
      initial = initial.add(perMinute.mul(end.sub(interval.start)))
    }
    return segments.length ? segments : undefined
  } catch (error) {
    if (!(error instanceof Unproved)) throw error
  }
}

/** Keep only the prefix on which every feasible family proves the same
 * starting amount and the same slope, including across different stage splits. */
export function commonWorkTotal(totals: (WorkTotal | undefined)[]): WorkTotal | undefined {
  if (!totals.length || !totals.every(total => total !== undefined)) return
  const series = totals
  if (series.some(total => total[0].initial.cmp(series[0][0].initial) !== 0)) return
  const indices = series.map(() => 0)
  const shared: WorkInterval[] = []
  let start = q(0)
  for (;;) {
    const active = series.map((total, i) => total[indices[i]])
    if (active.some(segment => segment.perMinute.cmp(active[0].perMinute) !== 0)) break
    const end = active.reduce((earliest, segment) => segment.end.cmp(earliest) < 0 ? segment.end : earliest, active[0].end)
    const previous = shared.at(-1)
    if (previous?.perMinute.cmp(active[0].perMinute) === 0) previous.end = end
    else shared.push({start, end, perMinute:active[0].perMinute, initial:amountAt(active[0], start)})
    active.forEach((segment, i) => { if (segment.end.cmp(end) === 0) indices[i]++ })
    start = end
    if (series.some((total, i) => indices[i] >= total.length)) break
  }
  return shared.length ? shared : undefined
}

function amountAt(segment: WorkInterval, time: Rational) {
  return segment.initial.add(segment.perMinute.mul(time.sub(segment.start)))
}

export function workTotalAt(total: WorkTotal, time: Rational) {
  const segment = total.find(s => time.cmp(s.start) >= 0 && time.cmp(s.end) <= 0)
  return segment && amountAt(segment, time)
}
