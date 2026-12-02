import { parameterIds, type Lesson, type Scalar } from '../domain/model'
import { q } from '../domain/rational'
import { displayUnit, sameGivenQuantity } from '../domain/units'
import { workerForOrderRate } from '../domain/workRate'
import { tr } from '../i18n/messages'
import { durationQuestionUnit } from './durationQuestionUnit'
import { join, localPhrase, type StoryContext, type StatementStory } from './statementStory'

type Relation = NonNullable<Lesson['relations']>[number]
const op = (s: Scalar, code: 'add' | 'div' | 'mul'): s is Extract<Scalar, {op:string}> =>
  typeof s === 'object' && 'op' in s && s.op === code

/** Match the two actual workers and their time denominators before interpreting the equality as joint work. */
function soloTimes(lesson: Lesson, relation: Relation) {
  const {scene} = lesson
  if (scene.environment !== 'work' || scene.independentStocks || scene.actors.length !== 2 || relation.label ||
    scene.actors.some(a => a.stages.length !== 1 || a.stages[0].start.kind !== 'time' ||
      a.stages[0].start.minutes !== '0' || a.stages[0].graph) ||
    !sameGivenQuantity(scene.initialStock ?? '0','0',lesson.parameters,scene.unit) ||
    displayUnit(scene.unit, 'en') !== 'job' || displayUnit(relation.unit, 'en') !== 'job' ||
    !sameGivenQuantity(scene.extent,'1',lesson.parameters,scene.unit)) return
  for (const [total, done] of [[relation.left, relation.right], [relation.right, relation.left]]) {
    if (!op(total,'mul')) continue
    for (const [rates, time] of [[total.left,total.right],[total.right,total.left]]) {
      if (!op(rates,'add') || typeof time !== 'object' || !('param' in time)) continue
      for (const [fast, slow] of [[rates.left,rates.right],[rates.right,rates.left]]) {
        if (!op(fast,'div') || !op(slow,'div') || !op(slow.right,'add') ||
            typeof fast.right === 'string' || !('param' in fast.right)) continue
        const solo = fast.right.param
        const [base, extra] = [slow.right.left,slow.right.right]
        if (typeof base === 'string' || !('param' in base) || base.param !== solo ||
          typeof extra === 'string' || !('param' in extra)) continue
        const first = workerForOrderRate(scene, scene.extent, fast)
        const second = workerForOrderRate(scene, scene.extent, slow)
        if (first && second && first !== second) return {first, second, time, extra, solo, done}
      }
    }
  }
}

export function soloOrderRelationText(lesson: Lesson, relation: Relation, quantity: (value: Scalar, unit:string) => string): string | undefined {
  const solo = soloTimes(lesson,relation)
  if (!solo || !parameterIds(solo.time).every(id => lesson.parameters.find(p => p.id === id)?.given) ||
    !parameterIds(solo.done).every(id => lesson.parameters.find(p => p.id === id)?.given)) return
  const time = quantity(solo.time,'h')
  return sameGivenQuantity(solo.done,lesson.scene.extent,lesson.parameters,relation.unit)
    ? tr('Вместе они выполняют весь заказ за {{0}}.', 'Together they finish the whole job in {{0}}.', time)
    : tr('За {{0}} совместной работы они выполняют {{1}}.', 'In {{0}} of working together, they complete {{1}}.', time, quantity(solo.done,relation.unit))
}

export function soloOrderStory(ctx: StoryContext): StatementStory | undefined {
  const {lesson} = ctx
  const [relation] = lesson.relations ?? []
  if (!relation || lesson.relations?.length !== 1 || lesson.question.kind !== 'parameter') return
  const match = soloTimes(lesson, relation)
  if (!match || lesson.question.paramId !== match.solo || !ctx.known(match.time,'min') || !ctx.known(match.done,relation.unit)) return
  const gap = ctx.known(match.extra,'min')
  if (!gap || gap.cmp(0) < 0) return
  const parameter = lesson.parameters.find(p => p.id === match.solo)
  if (!parameter || parameter.given) return
  const noExtraBounds = lesson.parameters.every(p => (p.given || p === parameter) && (!p.domain || (p === parameter && !p.domain.integer &&
    p.domain.max === undefined && (p.domain.min === undefined || q(p.domain.min).cmp(0) === 0))))
  const unit = displayUnit(parameter.unit,'en')
  const duration = unit === 'h' || unit === 'min' || unit === 'd' ? durationQuestionUnit(unit) : unit === 's' ? tr('секунд','seconds') : undefined
  return {
    facts: [join([localPhrase('{{0}} и {{1}} могут выполнить один и тот же заказ. Работая самостоятельно, {{1}} тратит на него на {{2}} больше времени, чем {{0}}.',
      '{{0}} and {{1}} can each do the same job. Working alone, {{1}} takes {{2}} longer than {{0}}.',
      ctx.actorName(match.first), ctx.actorName(match.second), ctx.amount(match.extra,'min')),
      ctx.bind({kind:'relation',relationId:relation.id})],' ')],
    question:duration ? localPhrase('За сколько {{0}} {{1}} выполнит этот заказ самостоятельно?', 'How many {{0}} would {{1}} take to finish the job alone?',duration,ctx.actorName(match.first))
      : localPhrase('За какое время {{0}} выполнит этот заказ самостоятельно? Ответ дайте в {{1}}.',
      'How long would {{0}} take to finish the job alone? Give your answer in {{1}}.',ctx.actorName(match.first),displayUnit(parameter.unit)),
    includesRelations:true, includesBounds:noExtraBounds,
  }
}
