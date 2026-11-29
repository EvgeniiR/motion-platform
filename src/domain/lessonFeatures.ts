import type { Lesson } from './model'

/** Requires private document 9 and public snapshot 7 because older clients change the
 * experiment or requested answer when they discard these fields. */
export function usesExtendedLessonModel({scene, question, parameters, relations}: Lesson) {
  return !!scene.independentStocks || scene.repeatRoute !== undefined ||
    parameters.some(p => p.domain?.integer) || relations?.some(r => r.label !== undefined) ||
    scene.actors.some(actor => actor.current !== undefined || actor.trialId !== undefined) ||
    (question.kind === 'catch' && question.answerQuantity === 'position')
}
