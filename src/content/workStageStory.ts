import { DomainError } from '../domain/errors'
import { parameterDomain, parameterIds, type Scalar } from '../domain/model'
import { q } from '../domain/rational'
import { unitConversion } from '../domain/units'
import { project, type Problem } from '../solver/facts'
import { swappedWorkSources, teamTransferSources } from '../solver/workshopArithmetic'
import { displayLesson } from './builtinLocale'
import { catalog } from './catalog'
import { join, line, localPhrase as say, type Phrase, type StatementStory, type StoryContext } from './statementStory'

function disclosed(ctx: StoryContext, source: Scalar, unit: string) {
  if (typeof source === 'string' || !('param' in source)) return
  const entry = ctx.lesson.parameters.find(parameter => parameter.id === source.param)
  if (!entry?.given || !unitConversion(entry.unit, unit)) return
  const value = ctx.known(source, unit)
  if (value?.cmp(0) === 1) return {value, text: ctx.amount(source, unit)}
}

function story(ctx: StoryContext, canonicalId: string, facts: Phrase[]): StatementStory {
  const relations = ctx.lesson.relations!
  const template = catalog.find(lesson => lesson.id === canonicalId)!
  const localized = displayLesson(template)
  // The catalog captions explain the algebra. Retain any distinct caption the teacher supplied.
  const unchanged = new Set([...template.relations!, ...localized.relations!].map(({id, label}) => JSON.stringify([id, label])))
  const captions = relations.flatMap(({id, label}) => label && !unchanged.has(JSON.stringify([id, label])) ? [label] : [])
  const used = new Set([
    ...relations.flatMap(relation => [...parameterIds(relation.left), ...parameterIds(relation.right)]),
    ...ctx.lesson.scene.actors.flatMap(actor => actor.stages.flatMap(stage => [
      ...parameterIds(stage.rate), ...(stage.start.kind === 'time' ? parameterIds(stage.start.minutes) : []),
    ])),
  ])
  // Durations, work rates and positive whole counts are already implicit in the measured orders.
  const bounds = ctx.lesson.parameters.map(parameter => {
    const domain = parameterDomain(parameter)
    const standardMinimum = domain?.min === undefined || q(domain.min).cmp(0) === 0
    const standardInteger = !domain?.integer || !!unitConversion(parameter.unit, 'чел.') || !!unitConversion(parameter.unit, 'item')
    return used.has(parameter.id) && standardMinimum && domain?.max === undefined && standardInteger ? '' : ctx.domainText(parameter)
  })
  return {facts:[join(facts, ' '), join(captions, '\n'), join(bounds, ' ')], includesRelations:true, includesBounds:true}
}

function teamSizes(ctx: StoryContext, problem: Problem): StatementStory | undefined {
  const found = teamTransferSources(problem)
  if (!found || !unitConversion(found.parameter.unit, 'h')) return
  const first = disclosed(ctx, found.first, 'чел.'), second = disclosed(ctx, found.second, 'чел.')
  const moved = disclosed(ctx, found.moved, 'чел.'), before = disclosed(ctx, found.before, 'h')
  if (!first || !second || !moved || !before || [first,second,moved].some(count => count.value.denominator !== 1n) ||
      second.value.cmp(moved.value) <= 0 || second.value.cmp(first.value) <= 0 || first.value.add(moved.value).cmp(second.value.sub(moved.value)) <= 0) return
  return story(ctx, 'work-transfer-between-teams', [
    say('Две бригады одновременно начали выполнять одинаковые заказы.', 'Two teams started identical orders at the same time.'),
    line(say('В первой бригаде было {{0}}, во второй — {{1}}', 'The first team had {{0}} and the second had {{1}}', first.text, second.text)),
    say('Все работают с одинаковой постоянной производительностью.', 'Everyone works at the same constant rate.'),
    say('Через {{0}} после начала в первой бригаде стало на {{1}} больше, а во второй — на столько же меньше. Обе бригады закончили одновременно.',
      '{{0}} after work started, the first team’s headcount increased by {{1}} and the second team’s decreased by the same number. Both teams finished at the same time.', before.text, moved.text),
  ])
}

function changesOfRate(ctx: StoryContext, problem: Problem): StatementStory | undefined {
  const found = swappedWorkSources(problem)
  if (!found || !unitConversion(found.parameter.unit, 'item') || typeof found.half !== 'string' || q(found.half).cmp('1/2') !== 0 ||
      ctx.known(problem.scene.extent, '%')?.cmp(100) !== 0) return
  const total = disclosed(ctx, found.total, 'item'), factor = disclosed(ctx, found.factor, '1')
  if (!total || !factor || total.value.denominator !== 1n) return
  return story(ctx, 'work-simultaneous-swap', [
    say('Работу над двумя заказами начали и закончили одновременно. Первый этап для обоих заказов закончился в один и тот же момент. На каждом этапе производительность по каждому заказу постоянна.',
      'Work on both orders started and finished at the same time. The first phase ended at the same time for both orders. Each order had a constant work rate within each phase.'),
    line(say('В первом заказе нужно изготовить {{0}}', 'The first order requires {{0}}', total.text)),
    say('Отношение производительности до смены этапа к производительности после смены равно {{0}} : 1.',
      'Its work rates before and after the change are in the ratio {{0}} to 1.', factor.text),
    say('Во втором заказе на каждом этапе выполнили ровно половину работы. Отношение производительности после смены к производительности до смены равно {{0}} : 1.',
      'Exactly half the second order was completed in each phase. Its work rates after and before the change are in the ratio {{0}} to 1.', factor.text),
    say('Искомая величина — число изделий, изготовленных в первом заказе до смены этапа.',
      'The quantity sought is the number of items completed on the first order before the change.'),
  ])
}

export function workStageStory(ctx: StoryContext): StatementStory | undefined {
  const {lesson} = ctx
  const {scene, question} = lesson
  if (scene.environment !== 'work' || !scene.independentStocks || scene.landmarks.length || scene.finiteWork ||
      scene.actors.some(actor => actor.trialId !== undefined) || lesson.relations?.length !== 3 ||
      lesson.eventFacts?.length || lesson.observations?.length || question.kind !== 'parameter') return
  try {
    const problem = project(lesson)
    if (problem.parameters.find(parameter => parameter.id === question.paramId)?.value !== undefined) return
    return teamSizes(ctx, problem) ?? changesOfRate(ctx, problem)
  } catch (error) {
    if (!(error instanceof DomainError)) throw error
  }
}
