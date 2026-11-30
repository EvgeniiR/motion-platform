import { DomainError } from '../domain/errors'
import { parameterDomain, sameScalar, type Actor, type Relation, type Scalar } from '../domain/model'
import { pairedMeasurement } from '../domain/pairedTrials'
import { q } from '../domain/rational'
import { displayUnit, unitConversion } from '../domain/units'
import { tr } from '../i18n/messages'
import { project } from '../solver/facts'
import { workEquationSetup } from '../solver/workEquationSetup'
import { statementDirection } from './statementNodes'
import { join, line, localPhrase as say, type StatementStory, type StoryContext } from './statementStory'

function namedGiven(ctx: StoryContext, source: Scalar) {
  if (typeof source === 'object' && 'param' in source)
    return ctx.lesson.parameters.find(parameter => parameter.id === source.param && parameter.given && parameter.unit.trim())
}

function remainingBounds(ctx: StoryContext, positive: ReadonlySet<string>) {
  return join(ctx.lesson.parameters.map(parameter => {
    const domain = parameterDomain(parameter)
    if (positive.has(parameter.id) && domain?.min !== undefined && q(domain.min).cmp(0) === 0 &&
        domain.max === undefined && !domain.integer) return ''
    return ctx.domainText(parameter)
  }), ' ')
}

function workerName(ctx: StoryContext, actor: Actor, position: 'opening' | 'subject') {
  return ctx.bind({kind:'actor',actorId:actor.id},undefined,position)
}

function rateIncrease(ctx: StoryContext, higher: Scalar, lower: Scalar) {
  const readIncrease = (term: Scalar) => {
    if (typeof term !== 'object' || !('op' in term) || term.op !== 'add') return
    const gap = sameScalar(term.left,lower) ? term.right : sameScalar(term.right,lower) ? term.left : undefined
    if (gap !== undefined && namedGiven(ctx,gap) && ctx.known(gap,ctx.units.rate)?.cmp(0) === 1) return gap
  }
  const direct = readIncrease(higher)
  if (direct) return {gap:direct,relation:undefined}
  for (const relation of ctx.lesson.relations ?? []) {
    if (relation.label || !unitConversion(relation.unit,ctx.units.rate)) continue
    const expanded = sameScalar(higher,relation.left) ? relation.right : sameScalar(higher,relation.right) ? relation.left : undefined
    const gap = expanded && readIncrease(expanded)
    if (gap) return {gap,relation}
  }
}

function separateOrderComparison(ctx: StoryContext): StatementStory | undefined {
  const {lesson,units,known,amount,bind} = ctx
  const {scene,question} = lesson
  if (question.kind !== 'parameter' || scene.finiteWork || scene.actors.length !== 2 || !lesson.relations?.length ||
      scene.actors.some(actor => actor.glyph !== 'worker' || actor.trialId !== undefined || actor.stages.length !== 2) ||
      known(scene.initialStock ?? '0',units.quantity)?.cmp(0) !== 0) return
  const target = lesson.parameters.find(parameter => parameter.id === question.paramId)
  if (!target || target.given || !unitConversion(target.unit,units.rate)) return
  const problem = project(lesson)
  for (const relation of lesson.relations) {
    // Rephrasing the comparison would discard a caption the author supplied.
    if (relation.label) continue
    const orders = workEquationSetup(problem,relation)?.separateOrders
    if (!orders) continue
    const {shorter,longer,gap,timeUnit} = orders
    const {left:firstVolume,right:firstRate} = shorter
    const {left:secondVolume,right:secondRate} = longer
    if ((!sameScalar({param:target.id},firstRate) && !sameScalar({param:target.id},secondRate)) ||
        statementDirection(lesson,secondRate,units.rate) !== 1 ||
        known(firstVolume,units.quantity)?.cmp(0) !== 1 || known(secondVolume,units.quantity)?.cmp(0) !== 1) continue
    const first = namedGiven(ctx,firstVolume), second = namedGiven(ctx,secondVolume), time = namedGiven(ctx,gap)
    const increase = rateIncrease(ctx,firstRate,secondRate)
    const rate = increase && namedGiven(ctx,increase.gap)
    const firstWorker = scene.actors.find(actor => sameScalar(actor.stages[0].rate,firstRate))
    const secondWorker = scene.actors.find(actor => sameScalar(actor.stages[0].rate,secondRate))
    if (!first || !second || !time || !increase || !rate || !firstWorker || !secondWorker || firstWorker === secondWorker) continue

    // The order sizes and both differences are original editable givens. The
    // displayed comparisons are equivalent to the recognized relations.
    const premises = line(say('{{0}} выполняет заказ объёмом {{1}}, а {{2}} — заказ объёмом {{3}}',
      '{{0}} completes an order of {{1}} and {{2}} completes an order of {{3}}',
      workerName(ctx,firstWorker,'opening'),amount(firstVolume,units.quantity),
      workerName(ctx,secondWorker,'subject'),amount(secondVolume,units.quantity)))
    const steady = tr('Каждый работает с постоянной производительностью.', 'Both work at constant rates.')
    const comparison = say('В первом заказе производительность на {{0}} выше, чем во втором. На второй заказ уходит на {{1}} больше времени, чем на первый.',
      'The rate for the first order is {{0}} higher than for the second. The second order takes {{1}} longer than the first.',
      amount(increase.gap,units.rate),amount(gap,timeUnit))
    const positive = new Set([first.id,second.id,time.id,rate.id,target.id])
    if (typeof firstRate === 'object' && 'param' in firstRate) positive.add(firstRate.param)
    if (typeof secondRate === 'object' && 'param' in secondRate) positive.add(secondRate.param)
    const otherRelations = lesson.relations.filter((entry: Relation) => entry !== relation && entry !== increase.relation)
      .map(entry => bind({kind:'relation',relationId:entry.id}))
    return {facts:[join([premises,steady,comparison],' '),remainingBounds(ctx,positive),join(otherRelations,' ')],
      includesBounds:true,includesRelations:true}
  }
}

function soloToJoint(ctx: StoryContext): StatementStory | undefined {
  const {lesson, units, known, amount} = ctx
  const {scene, question} = lesson
  if (question.kind !== 'stockTarget' || scene.independentStocks || scene.actors.length < 2 ||
      known(scene.initialStock ?? '0',units.quantity)?.cmp(0) !== 0 || !sameScalar(question.target,scene.extent)) return
  const order = known(scene.extent,units.quantity)
  if (!order || order.cmp(0) <= 0) return

  const positive = new Set<string>()
  const orderParameter = namedGiven(ctx,scene.extent)
  if (orderParameter) positive.add(orderParameter.id)
  const measurements = []
  for (const actor of scene.actors) {
    const [stage] = actor.stages
    if (actor.glyph !== 'worker' || actor.trialId !== undefined || actor.stages.length !== 1 || stage.docked ||
        stage.graph || stage.start.kind !== 'time' || known(stage.start.minutes,units.time)?.cmp(0) !== 0 ||
        known(actor.initial,units.quantity)?.cmp(0) !== 0) return
    const sample = pairedMeasurement(stage.rate,scene,known)?.sample
    if (!sample || !sameScalar(sample.amountSource,scene.extent)) return
    const soloTime = namedGiven(ctx,sample.timeSource)
    if (!soloTime) return
    positive.add(soloTime.id)
    measurements.push(line(say('{{0}} справится за {{1}}',
      '{{0}} can finish in {{1}}',workerName(ctx,actor,'opening'),amount(sample.timeSource,sample.timeUnit))))
  }

  const intro = displayUnit(units.quantity,'en') === 'job' && order.cmp(1) === 0
    ? tr('Каждый исполнитель может выполнить весь заказ самостоятельно.', 'Each worker can complete the entire job alone.')
    : join([line(say('Объём общего заказа — {{0}}','The whole order amounts to {{0}}',
      amount(scene.extent,units.quantity,false,{kind:'scene',field:'extent'}))),
      tr('Каждый исполнитель может выполнить его самостоятельно.','Each worker can complete it alone.')],' ')
  const start = measurements.length === 2
    ? tr('Оба исполнителя начинают одновременно и выполняют один заказ.', 'Both workers start at the same time and work on one order.')
    : tr('Все исполнители начинают одновременно и выполняют один заказ.', 'All the workers start at the same time and work on one order.')
  const joint = join([start,tr('Каждый работает с той же постоянной производительностью, что и по отдельности. Их вклады складываются.',
    'Each keeps the same constant rate as when working alone. Their contributions add together.')],' ')
  return {facts:[join([intro,...measurements],' '),joint,remainingBounds(ctx,positive)],includesBounds:true}
}

export function workRateStory(ctx: StoryContext): StatementStory | undefined {
  const {lesson} = ctx
  if (lesson.scene.environment !== 'work' || lesson.workComparison || lesson.scene.repeatRoute) return
  try {
    return soloToJoint(ctx) ?? separateOrderComparison(ctx)
  } catch (error) {
    if (!(error instanceof DomainError || error instanceof RangeError)) throw error
  }
}
