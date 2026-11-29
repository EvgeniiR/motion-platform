import type { Lesson } from '../domain/model'
import type { RingDeparture } from '../scene/projection'
import { sameGivenQuantity } from '../domain/units'
import { q, type Rational } from '../domain/rational'
import { compileScene, type Simulation } from '../domain/simulation'
import type { SceneResolution } from '../solver/sceneInference'

export function graphSpeedMask(lesson: Lesson) {
  const question = lesson.question
  if (question.kind !== 'graphSpeed') return
  const stage = lesson.scene.actors.find(actor => actor.id === question.actorId)?.stages.find(stage => stage.id === question.stageId)
  if (!stage?.graph || stage.start.kind !== 'time' || typeof stage.start.minutes !== 'string') return
  const start = q(stage.start.minutes)
  const end = q(stage.graph.endMinutes)
  return (time: Rational) => time.cmp(start) >= 0 && time.cmp(end) < 0 ? question.actorId : undefined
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
  return { basis: proof.kind, lesson: source, simulation: timeAxis(source.scene.duration) }
}
