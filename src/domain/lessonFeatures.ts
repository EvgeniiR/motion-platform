import type { Lesson } from './model'

/** Requires private document 9 and public snapshot 7 because older clients change the
 * experiment or requested answer when they discard these fields. */
export function usesExtendedLessonModel({scene, question, parameters, relations}: Lesson) {
  return !!scene.independentStocks || ('repeatRoute' in scene && scene.repeatRoute !== undefined) ||
     parameters.some(p => p.domain?.integer) || relations?.some(r => r.label !== undefined) ||
     scene.actors.some(actor => 'current' in actor && actor.current !== undefined) || (question.kind === 'catch' &&
    'answerQuantity' in question && question.answerQuantity === 'position')
}
