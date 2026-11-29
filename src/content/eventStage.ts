import type { Actor, Lesson } from '../domain/model'
import { tr } from '../i18n/messages'

export function eventActorName(actor: Actor): string {
  if (actor.glyph === 'boat' && actor.name === tr('Катер', 'Motorboat')) return tr('катера', 'the motorboat')
  if (actor.glyph === 'boat' && actor.name === tr('Лодка', 'Boat')) return tr('лодки', 'the boat')
  if (actor.glyph === 'raft' && actor.name === tr('Плот', 'Raft')) return tr('плота', 'the raft')
  return tr('участника «{{0}}»', '“{{0}}”', actor.name)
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
    const qualifier = visits && visits.length > 1 ? tr(' (этап {{0}})', ' (stage {{0}})', number) : ''
    const description = mark
      ? tr('прибытия {{0}} к отметке «{{1}}»{{2}}', 'the arrival of {{0}} at marker “{{1}}”{{2}}', actorName, mark.label, qualifier)
      : number === 1 ? tr('начала первого этапа {{0}}', 'the start of the first stage for {{0}}', actorName)
      : tr('начала этапа {{0}} {{1}}', 'the start of stage {{0}} for {{1}}', number, actorName)
    const label = actor.name + tr(' · этап {{0}}', ' · stage {{0}}', number) + (mark ? ' · ' + mark.label : '')
    return {stageId: stage.id, actorId: actor.id, description, label}
  }))
}
