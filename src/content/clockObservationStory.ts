import { minutesPerPeriod, parameterDomain, sameScalar, type Scalar } from '../domain/model'
import { q } from '../domain/rational'
import { unitConversion } from '../domain/units'
import { join, localPhrase as say, type StatementStory, type StoryContext } from './statementStory'

type Operation = Extract<Scalar, {op: string}>

function operation(value: Scalar, op: Operation['op']): Operation | undefined {
  if (typeof value === 'object' && 'op' in value && value.op === op) return value
}

/** Express the declared equation as an observed coincidence on a standard dial. */
export function clockObservationStory(ctx: StoryContext, reading: string): StatementStory | undefined {
  const {question, scene, parameters, relations, observations, eventFacts} = ctx.lesson
  if (question.kind !== 'parameter' || relations?.length !== 1 || observations?.length || eventFacts?.length) return
  const target = parameters.find(parameter => parameter.id === question.paramId && !parameter.given)
  const [relation] = relations
  if (!target || relation.label || !unitConversion(target.unit, 'min')) return
  const toMinutes = unitConversion(relation.unit, 'min')
  if (!toMinutes) return

  const variable = {param:target.id}
  const waiting = sameScalar(relation.left, variable) ? relation.right
    : sameScalar(relation.right, variable) ? relation.left : undefined
  if (!waiting) return
  const quotient = operation(waiting, 'div')
  const angle = quotient && operation(quotient.left, 'add')
  const subsequentTurns = angle && operation(angle.right, 'mul')
  const intervals = subsequentTurns && operation(subsequentTurns.left, 'sub')
  const hour = scene.actors.find(actor => actor.glyph === 'hourHand')!
  const minute = scene.actors.find(actor => actor.glyph === 'minuteHand')!
  if (!quotient || !angle || !subsequentTurns || !intervals ||
      !sameScalar(angle.left, hour.initial) || !sameScalar(subsequentTurns.right, scene.extent) ||
      !sameScalar(intervals.right, '1') || !sameScalar(quotient.right, {op:'sub', left:minute.stages[0].rate, right:hour.stages[0].rate})) return

  const ordinal = intervals.left
  if (typeof ordinal !== 'object' || !('param' in ordinal)) return
  const index = parameters.find(parameter => parameter.id === ordinal.param && parameter.given)
  if (!index || (index.unit !== '1' && index.unit !== '')) return
  const count = ctx.known(ordinal, '1')!
  const lead = ctx.known(hour.initial, ctx.units.quantity)!
  if (count.denominator !== 1n || count.cmp(1) < 0 || lead.cmp(0) <= 0 ||
      ctx.known(minute.initial, ctx.units.quantity)?.cmp(0) !== 0) return

  // The equation's literals use its own units. Verify that it gives the same
  // elapsed time as one initial gain followed by full turns of relative gain.
  const turn = ctx.known(scene.extent, ctx.units.quantity)!
  const gain = ctx.known(quotient.right, ctx.units.rate)!
  const elapsed = lead.add(turn.mul(count.sub(1))).div(gain).mul(minutesPerPeriod(scene.period))
  if (ctx.known(waiting, relation.unit)?.mul(toMinutes).cmp(elapsed) !== 0) return

  const bounds = parameters.map(parameter => {
    const domain = parameterDomain(parameter)
    if (parameter === target && domain?.max === undefined && !domain?.integer &&
        (domain?.min === undefined || q(domain.min).cmp(0) <= 0)) return ''
    return ctx.domainText(parameter)
  })
  return {
    facts:[say('В начале отсчёта часы показывают {{0}}. Считайте совпадения часовой и минутной стрелок после этого момента. Рассмотрите совпадение № {{1}}.',
      'At the start, the clock reads {{0}}. Count coincidences of the hour and minute hands after that moment. Consider coincidence number {{1}}.',
      ctx.bind({kind:'clockStart'}, reading), ctx.amount(ordinal, '1')), join(bounds, ' ')],
    includesBounds:true, includesRelations:true,
  }
}
