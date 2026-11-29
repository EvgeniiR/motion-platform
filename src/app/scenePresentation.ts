import type { Lesson } from '../domain/model'
import type { RingDeparture } from '../scene/projection'
import { sameGivenQuantity } from '../domain/units'
import { q } from '../domain/rational'
import { compileScene, type Simulation } from '../domain/simulation'
import { workTotalAt } from '../solver/workTotal'
import { resolveScene, type SceneResolution } from '../solver/sceneInference'
import { calculatedPlaybackEnd, type StatedReadingReferences } from '../scene/calculatedReadings'

export function extendCalculatedWindow(lesson: Lesson, proof: SceneResolution, references?: StatedReadingReferences) {
  if (proof.kind !== 'absolute' || !calculatedPlaybackEnd(lesson, proof.simulation, proof.inferred, references)) return proof
  const end = proof.simulation.duration
  const step = end.cmp(60) <= 0 ? 10n : end.cmp(180) <= 0 ? 30n : 60n
  const duration = ((end.div(String(step)).floor() + 1n) * step).toString()
  const wider = resolveScene({...lesson, scene:{...lesson.scene, duration}})
  return wider.kind === 'absolute' ? wider : proof
}

// A time axis also lets the class select an authored reading before a trajectory is known.
function timeAxis(minutes: string): Simulation {
  const duration = q(minutes)
  return { duration, extent: q(1), events: [], unreached: [], knots: [],
    stateAt: time => ({ time: q(time), actors: [] }) }
}

export function presentScene(source: Lesson, proof: SceneResolution, trial: boolean) {
  if (trial) return { basis: 'trial' as const, lesson: source, simulation: compileScene(source) }
  if (proof.kind === 'absolute' || proof.kind === 'relative') {
    const departures: RingDeparture[] | undefined = proof.kind === 'relative' ? source.scene.landmarks.flatMap(mark => {
      const actorIndex = source.scene.actors.findIndex(actor => sameGivenQuantity(actor.initial, mark.at, source.parameters, source.scene.unit))
      return actorIndex < 0 ? [] : [{id:mark.id, label:mark.label, actorIndex}]
    }) : undefined
    return { basis: proof.kind, lesson: proof.lesson, simulation: proof.simulation, departures }
  }
  const simulation = timeAxis(source.scene.duration)
  if (proof.kind === 'underdetermined' && proof.workTotal) {
    const total = proof.workTotal
    simulation.knots = [q(0), ...total.map(segment => segment.end)]
    simulation.stateAt = time => ({time:q(time), actors:[], stock:workTotalAt(total, q(time))})
    return {basis:proof.kind, lesson:source, simulation, totalThrough:total[total.length - 1].end}
  }
  return { basis: proof.kind, lesson: source, simulation }
}
