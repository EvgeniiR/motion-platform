import { parameterIds } from '../domain/model'
import { reader, type Problem } from './facts'

/** Read only landmarks whose coordinates are stated, independently of a solved branch. */
export function statedCoordinateLandmarks(problem: Problem) {
  const read = reader(problem)
  return problem.scene.landmarks.flatMap(mark => {
    if (!parameterIds(mark.at).every(id => problem.parameters.some(p => p.id === id && p.value !== undefined))) return []
    try {
      return [{mark, coordinate:read(mark.at, problem.scene.unit).exact()}]
    } catch {
      // An unused landmark expression need not have a value for the proof to succeed.
      return []
    }
  })
}

export function sceneCoordinateOrigin(problem: Problem) {
  return statedCoordinateLandmarks(problem).find(({mark, coordinate}) => mark.label.trim() && coordinate.cmp(0) === 0)?.mark.label
}
