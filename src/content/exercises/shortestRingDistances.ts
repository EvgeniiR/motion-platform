import type { Lesson } from '../../domain/model'
import { exercises } from '.'
import type { ShortestRingDistancesEvidence } from './model'
import { exercisePremiseShape } from './premiseShape'

const authored = new Map<string, ShortestRingDistancesEvidence>()
for (const exercise of exercises) {
  const evidence = exercise.statementEvidence
  if (typeof evidence === 'object' && evidence.kind === 'shortest-ring-distances')
    authored.set(exercisePremiseShape(exercise.lesson), evidence)
}

/** The declared pairs distinguish these observations from the drawing's coordinates. */
export function shortestRingDistances(lesson: Lesson): ShortestRingDistancesEvidence | undefined {
  if (lesson.scene.environment !== 'ring' || lesson.scene.actors.length || lesson.question.kind !== 'parameter') return
  return authored.get(exercisePremiseShape(lesson))
}
