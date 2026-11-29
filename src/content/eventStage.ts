import { usesPreviousStatementWording } from './statementWording'
import { actorProseName } from './actorProseName'
import { statementSubjectName } from './statementNames'
import type { Actor, Lesson } from '../domain/model'
import { appLocale, tr } from '../i18n/messages'

const vesselGenitive: Readonly<Record<string, string>> = {
  'Баржа':'баржи', 'Баркас':'баркаса', 'Понтон':'понтона', 'Теплоход':'теплохода', 'Яхта':'яхты',
}

export function eventActorName(actor: Actor, lesson: Lesson): string {
  if (appLocale() === 'en') return usesPreviousStatementWording() ? actorProseName(actor) : statementSubjectName(lesson, actor)
  if (actor.glyph === 'boat' && actor.name === 'Катер') return 'катера'
  if (actor.glyph === 'boat' && actor.name === 'Лодка') return 'лодки'
  if (actor.glyph === 'raft' && actor.name === 'Плот') return 'плота'
  if (actor.glyph === 'boat' && !usesPreviousStatementWording() && statementSubjectName(lesson, actor) !== actor.name) {
    const genitive = vesselGenitive[actor.name]
    if (genitive) return genitive
  }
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
    const actorName = eventActorName(actor, lesson)
    const visits = mark && actor.stages.filter(({start}) =>
      start.kind === 'reaches' && start.actorId === actor.id && start.markId === mark.id)
    const qualifier = visits && visits.length > 1 ? tr(' (этап {{0}})', ' (stage {{0}})', number) : ''
    const description = mark
      ? tr('прибытия {{0}} к отметке «{{1}}»{{2}}', 'the arrival of {{0}} at landmark {{1}}{{2}}', actorName, mark.label, qualifier)
      : number === 1 ? tr('начала первого этапа {{0}}', 'the start of the first stage for {{0}}', actorName)
      : tr('начала этапа {{0}} {{1}}', 'the start of stage {{0}} for {{1}}', number, actorName)
    const label = actor.name + tr(' · этап {{0}}', ' · stage {{0}}', number) + (mark ? ' · ' + mark.label : '')
    return {stageId: stage.id, actorId: actor.id, description, label}
  }))
}
