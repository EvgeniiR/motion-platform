import { Rational } from '../domain/rational'
import type { Frame } from '../domain/simulation'

/** Only multiples of the circumference represent the reference actor's point.
 * Bound the number of guides before iterating, even on very long journeys. */
export function ringLevels(extent: Rational, min: Rational, max: Rational, intervals: number) {
  const required = max.sub(min).div(extent).div(Math.max(1, intervals))
  const stride = -required.mul(-1).floor() || 1n
  const step = extent.mul(new Rational(stride))
  const first = -min.div(step).mul(-1).floor()
  const last = max.div(step).floor()
  const values: Rational[] = []
  for (let lap = first; lap <= last; lap++) values.push(step.mul(new Rational(lap)))
  return {values, stride}
}

/** Invert the displayed linear segment at an exact lap level near the tap. */
export function ringCrossing(frames: Frame[], level: Rational, near: Rational, tolerance: Rational, referenceId: string) {
  const earliest = near.sub(tolerance), latest = near.add(tolerance)
  let closest: {time: Rational; actorId:string; distance:Rational} | undefined
  for (let i = 1; i < frames.length; i++) {
    const start = frames[i-1], end = frames[i]
    if (start.time.cmp(latest) > 0 || end.time.cmp(earliest) < 0) continue
    for (const [index, actor] of start.actors.entries()) {
      if (actor.id === referenceId) continue
      const change = end.actors[index].position.sub(actor.position)
      if (change.cmp(0) === 0) continue
      const fraction = level.sub(actor.position).div(change)
      if (fraction.cmp(0) < 0 || fraction.cmp(1) > 0) continue
      const time = start.time.add(end.time.sub(start.time).mul(fraction))
      const distance = time.sub(near).abs()
      if (distance.cmp(tolerance) <= 0 && (!closest || distance.cmp(closest.distance) < 0)) {
        closest = {time, actorId:actor.id, distance}
      }
    }
  }
  return closest
}
