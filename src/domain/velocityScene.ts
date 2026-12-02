import { DomainError } from './errors'
import { isLinearRoute, type Observation, type Scene } from './model'
import { tr } from '../i18n/messages'
import { q, type Rational } from './rational'
import type { Frame, Simulation } from './simulation'
import { sceneUnits, unitConversion } from './units'
import { splitUnit } from './unitRegistry'

/** A linear scene can track a velocity ordinate in the model's position slot. */
export function velocitySceneUnits(scene: Pick<Scene,'environment'|'unit'|'period'>) {
  if (!isLinearRoute(scene.environment)) return
  try { if (!unitConversion(scene.unit, 'm/s')) return }
  catch (error) {
    if (error instanceof DomainError) return // The unit field can be incomplete during editing.
    throw error
  }
  const {quantity, rate} = sceneUnits(scene)
  const [numerator, operator] = splitUnit(quantity)
  const distance = (operator === '/' || operator === '⁄') && unitConversion(numerator, 'm') ? numerator : 'm'
  return {speed:quantity, acceleration:rate, distance, distancePerSpeedMinute:unitConversion(quantity + '·min', distance)!}
}

/** Persisted observations use the model ordinate and its total variation.
 * The integrated trip distance is a separate calculated reading. */
export function velocityObservationLabel(scene: Scene, kind: Observation['quantity']['kind']) {
  if ((kind !== 'position' && kind !== 'distance') || !velocitySceneUnits(scene)) return
  return kind === 'position' ? tr('Скорость', 'Velocity') : tr('Суммарное изменение скорости', 'Total variation in velocity')
}

/** Integrate |v| over an interval on which v is linear. Use two triangles
 * when the vehicle changes direction within the interval. */
export function speedArea(from: Rational, to: Rational, elapsed: Rational) {
  const a = from.abs(), b = to.abs(), sum = a.add(b)
  return from.cmp(0) * to.cmp(0) < 0
    ? a.mul(a).add(b.mul(b)).mul(elapsed).div(sum.mul(2))
    : sum.mul(elapsed).div(2)
}

/** Time to an interior zero of a straight velocity segment. */
export function velocityZeroAfter(from: Rational, to: Rational, elapsed: Rational) {
  if (from.cmp(0) * to.cmp(0) < 0) return elapsed.mul(from.abs()).div(from.abs().add(to.abs()))
}

export function velocityReadings(units: NonNullable<ReturnType<typeof velocitySceneUnits>>, simulation: Simulation) {
  const samples = simulation.knots.map(time => simulation.stateAt(time))
  const crossingTimes = new Map<string,Rational>()
  const tracks = new Map(samples[0]?.actors.map((actor, index) => {
    let distance = q(0)
    const intervals = samples.slice(0,-1).map((sample, i) => {
      const next = samples[i+1]
      const start = sample.time, end = next.time, elapsed = end.sub(start)
      const {position:from, rate} = sample.actors[index]
      const to = next.actors[index].position
      const zero = velocityZeroAfter(from,to,elapsed)
      if (zero) {
        const cross = start.add(zero)
        crossingTimes.set(cross.toString(), cross)
      }
      const interval = {start, from, rate, distance}
      distance = distance.add(speedArea(from,to,elapsed).mul(units.distancePerSpeedMinute))
      return interval
    })
    return [actor.id, intervals] as const
  }))
  return {
    // Distance is quadratic between rate changes and zeroes of the velocity.
    distanceKnots: [...simulation.knots, ...crossingTimes.values()].sort((a,b) => a.cmp(b)),
    read(frame: Frame, index: number, metric: 'position'|'rate'|'distance'): Rational {
      const {id, position, rate} = frame.actors[index]
      if (metric === 'position') return position
      const intervals = tracks.get(id)
      if (!intervals?.length) return metric === 'rate' ? rate : q(0)
      let lo = 0, hi = intervals.length
      while (lo + 1 < hi) {
        const mid = Math.floor((lo + hi) / 2)
        if (intervals[mid].start.cmp(frame.time) <= 0) lo = mid
        else hi = mid
      }
      const interval = intervals[lo]
      // At the end of the display use the final interval's slope.
      if (metric === 'rate') return interval.rate
      return interval.distance.add(speedArea(interval.from, position, frame.time.sub(interval.start)).mul(units.distancePerSpeedMinute))
    },
  }
}
