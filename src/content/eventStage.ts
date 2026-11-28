import type { Actor, Lesson } from '../domain/model'

export function eventActorName(actor: Actor): string {
  if (actor.glyph === 'boat' && actor.name === 'Катер') return 'катера'
  if (actor.glyph === 'boat' && actor.name === 'Лодка') return 'лодки'
  if (actor.glyph === 'raft' && actor.name === 'Плот') return 'плота'
  return 'участника «' + actor.name + '»'
}

/** Stage IDs survive edits and reordering. Labels describe the current onset
 * without consulting the animation or the author's private trial values. */
export function eventStages(lesson: Lesson) {
  return lesson.scene.actors.flatMap(actor => actor.stages.map((stage, index) => {
    const { start } = stage
    const number = index + 1
    const mark = start.kind === 'reaches' && start.actorId === actor.id
      ? lesson.scene.landmarks.find(mark => mark.id === start.markId) : undefined
    const actorName = eventActorName(actor)
    const visits = mark && actor.stages.filter(({start}) =>
      start.kind === 'reaches' && start.actorId === actor.id && start.markId === mark.id)
    const description = mark
      ? 'прибытия ' + actorName + ' к отметке «' + mark.label + '»' + (visits && visits.length > 1 ? ' (этап ' + number + ')' : '')
      : (number === 1 ? 'начала первого этапа ' : 'начала этапа ' + number + ' ') + actorName
    const label = actor.name + ' · этап ' + number + (mark ? ' · ' + mark.label : '')
    return {stageId: stage.id, actorId: actor.id, description, label}
  }))
}
