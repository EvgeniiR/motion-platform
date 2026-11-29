import { DomainError } from './errors'
import type { Lesson } from './model'
import { differentRouteTrials } from './routeTrials'

export function questionInteractionIssue({scene, question}: Lesson) {
  if (!('firstId' in question)) return
  if (scene.independentStocks) return 'question.kind'
  if (differentRouteTrials(scene, question.firstId, question.secondId)) return 'question.secondId'
  if (question.kind === 'catch') {
    const anchor = scene.actors.find(actor => actor.stages.some(stage => stage.id === question.afterStageId))
    if (anchor && differentRouteTrials(scene, question.firstId, anchor.id)) return 'question.afterStageId'
  }
}

/** An elapsed observation compares two readings on their own clocks. A movement
 * trigger is causal and requires the watched actor to be present in the same run. */
export function validateExperimentInteractions(lesson: Lesson) {
  const field = questionInteractionIssue(lesson)
  if (field) throw new DomainError('experiment', field)
  const {scene} = lesson
  for (const actor of scene.actors) {
    for (const {id, start} of actor.stages)
      if ('actorId' in start && differentRouteTrials(scene, actor.id, start.actorId))
        throw new DomainError('experiment', id + '.actorId')
  }
}
