import type { Lesson } from '../domain/model'
import { q } from '../domain/rational'
import { compileScene, type Simulation } from '../domain/simulation'
import type { SceneResolution } from '../solver/sceneInference'

// A time axis also lets the class select an authored reading before a trajectory is known.
function timeAxis(minutes: string): Simulation {
  const duration = q(minutes)
  return { duration, extent: q(1), events: [], unreached: [], knots: [],
    stateAt: time => ({ time: q(time), actors: [] }) }
}

export function presentScene(source: Lesson, proof: SceneResolution, trial: boolean) {
  if (trial) return { basis: 'trial' as const, lesson: source, simulation: compileScene(source) }
  if (proof.kind === 'absolute' || proof.kind === 'relative') {
    return { basis: proof.kind, lesson: proof.lesson, simulation: proof.simulation }
  }
  return { basis: proof.kind, lesson: source, simulation: timeAxis(source.scene.duration) }
}
