import { parameterDomain, sameScalar, type Actor, type Landmark, type Parameter, type Relation, type Scalar, type Stage } from '../domain/model'
import { q } from '../domain/rational'
import { unitConversion } from '../domain/units'
import { velocitySceneUnits } from '../domain/velocityScene'
import { appLocale } from '../i18n/locale'
import { isSimpleQuantitySymbol, statementDirection } from './statementNodes'
import { join, localPhrase as say, type Phrase, type StatementStory, type StoryContext } from './statementStory'

type Reference = Extract<Scalar, {param: string}>
type Operation = Extract<Scalar, {op: string}>
type Departure = Stage & {start: {kind: 'time'; minutes: Scalar}}
type Trip = {
  actor: Actor
  departure: Departure
  arrival: Landmark
  change?: {stage: Stage; at: Landmark}
}

const operation = (value: Scalar, op: Operation['op']): value is Operation =>
  typeof value === 'object' && 'op' in value && value.op === op
const expr = (op: Operation['op'], left: Scalar, right: Scalar): Scalar => ({op, left, right})
const reference = (value: Scalar): value is Reference => typeof value === 'object' && 'param' in value
const zero = (value: Scalar) => typeof value === 'string' && q(value).cmp(0) === 0

function trip(ctx: StoryContext, actor: Actor): Trip | undefined {
  const {stages} = actor
  if (!zero(actor.initial) || actor.length !== undefined || actor.current !== undefined ||
      stages.length < 2 || stages.length > 3 || stages.some(stage => stage.graph || stage.docked)) return
  const [departure] = stages
  const end = stages.at(-1)!
  if (departure.start.kind !== 'time' || ctx.known(end.rate, ctx.units.rate)?.cmp(0) !== 0) return
  const mark = (stage: Stage) => {
    const {start} = stage
    return start.kind === 'reaches' && start.actorId === actor.id
      ? ctx.lesson.scene.landmarks.find(point => point.id === start.markId) : undefined
  }
  const arrival = mark(end)
  if (!arrival) return
  const change = stages.length === 3 ? mark(stages[1]) : undefined
  if (stages.length === 3 && (!change || change === arrival)) return
  return {actor, departure:{...departure,start:departure.start}, arrival, change:change && {stage:stages[1], at:change}}
}

function namedPositive(ctx: StoryContext, value: Scalar, unit: string): value is Reference {
  if (!reference(value)) return false
  const given = ctx.lesson.parameters.find(p => p.id === value.param)
  return !!given?.given && !!unitConversion(given.unit, unit) && ctx.known(value, unit)?.cmp(0) === 1
}

function timeEquality<T>(ctx: StoryContext, match: (left: Scalar, right: Scalar) => T | undefined) {
  for (const relation of ctx.lesson.relations ?? []) {
    if (!unitConversion(relation.unit,'h')) continue
    const data = match(relation.left,relation.right) ?? match(relation.right,relation.left)
    if (data !== undefined) return {relation, data}
  }
}

function result(ctx: StoryContext, facts: Phrase[], relation: Relation, speed: Parameter): StatementStory {
  const otherRelations = ctx.lesson.relations!.filter(item => item !== relation || item.label)
  const bounds = parameterDomain(speed)
  const impliedPositive = bounds?.min !== undefined && zero(bounds.min) && bounds.minExclusive &&
    bounds.max === undefined && !bounds.integer
  return {
    facts:[
      join(facts,' '),
      join(otherRelations.map(item => ctx.bind({kind:'relation', relationId:item.id})), ' '),
      ...(impliedPositive ? [join(ctx.lesson.parameters.filter(parameter => parameter !== speed).map(ctx.domainText),' ')] : []),
    ],
    includesRelations:true, includesBounds:impliedPositive,
  }
}

function name(ctx: StoryContext, trip: Trip, opening = false): Phrase {
  return ctx.bind({kind:'actor', actorId:trip.actor.id}, undefined, opening ? 'opening' : 'subject')
}

function atArrival(ctx: StoryContext, trip: Trip): Phrase {
  return ctx.bind({kind:'landmark', markId:trip.arrival.id, field:'name'}, undefined,
    appLocale() === 'ru' ? 'towardsPlace' : 'atPlace')
}

function speedMeaning(ctx: StoryContext, speed: Parameter, traveller?: Trip): Phrase {
  if (!isSimpleQuantitySymbol(speed.label)) return ''
  const symbol = ctx.bind({kind:'parameter', paramId:speed.id, field:'label'})
  return traveller
    ? say('{{0}} — скорость, с которой едет {{1}}.', '{{0}} denotes the speed of {{1}}.', symbol, name(ctx,traveller))
    : say('{{0}} — скорость во второй поездке.', '{{0}} denotes the speed on the second trip.', symbol)
}

function startTogether(ctx: StoryContext, first: Trip, second: Trip): Phrase {
  const origins = ctx.lesson.scene.landmarks.filter(point => zero(point.at))
  if (origins.length !== 1) return say('{{0}} и {{1}} одновременно выезжают из одного пункта по прямой дороге.',
    '{{0}} and {{1}} set off together from the same point along a straight road.', name(ctx,first,true), name(ctx,second))
  const from = ctx.bind({kind:'landmark', markId:origins[0].id, field:'name'}, undefined, 'fromPlace')
  return say('{{0}} и {{1}} одновременно выезжают {{2}} по прямой дороге.',
    '{{0}} and {{1}} set off together {{2}} along a straight road.', name(ctx,first,true), name(ctx,second), from)
}

function equalArrival(ctx: StoryContext, steady: Trip, split: Trip, speed: Parameter): StatementStory | undefined {
  const {units} = ctx
  const change = split.change
  const pace = steady.departure.rate
  if (steady.change || !change || !sameScalar(pace,{param:speed.id}) ||
      !namedPositive(ctx,split.departure.rate,units.rate)) return
  const gain = change.stage.rate
  if (!operation(gain,'add')) return
  const advantage = sameScalar(gain.left,pace) ? gain.right : sameScalar(gain.right,pace) ? gain.left : undefined
  if (!advantage || !namedPositive(ctx,advantage,units.rate)) return
  const first = change.at.at
  const finish = steady.arrival.at
  if (!namedPositive(ctx,first,units.quantity) || !operation(finish,'add')) return
  const second = sameScalar(finish.left,first) ? finish.right : sameScalar(finish.right,first) ? finish.left : undefined
  if (!second || !namedPositive(ctx,second,units.quantity)) return
  const wholeTime = expr('div',finish,pace)
  const firstTime = expr('div',first,split.departure.rate)
  const secondTime = expr('div',second,gain)
  const equality = timeEquality(ctx,(left,right) => sameScalar(left,wholeTime) && operation(right,'add') &&
    (sameScalar(right.left,firstTime) && sameScalar(right.right,secondTime) ||
      sameScalar(right.left,secondTime) && sameScalar(right.right,firstTime)) ? true : undefined)
  if (!equality) return
  return result(ctx, [
    startTogether(ctx,steady,split),
    say('{{0}} сохраняет постоянную скорость на всём пути.', '{{0}} keeps a constant speed for the whole trip.', name(ctx,steady,true)),
    say('{{0}} первые {{1}} едет со скоростью {{2}}. На оставшихся {{3}} едет на {{4}} быстрее, чем {{5}}.',
      '{{0}} covers the first {{1}} at {{2}}. Over the remaining {{3}}, the speed is {{4}} higher than that of {{5}}.',
      name(ctx,split,true), ctx.amount(first,units.quantity), ctx.stageRate(split.actor,split.departure,true),
      ctx.amount(second,units.quantity), ctx.amount(advantage,units.rate), name(ctx,steady)),
    say('Оба приезжают {{0}} одновременно.', 'Both finish {{0}} at the same time.', atArrival(ctx,steady)),
    speedMeaning(ctx,speed,steady),
  ], equality.relation, speed)
}

function speedAdvantage(slow: Scalar, fast: Scalar, target: Reference): Scalar | undefined {
  if (sameScalar(slow,target) && operation(fast,'add')) {
    return sameScalar(fast.left,slow) ? fast.right : sameScalar(fast.right,slow) ? fast.left : undefined
  }
  if (sameScalar(fast,target) && operation(slow,'sub') && sameScalar(slow.left,fast)) return slow.right
}

function travelTimeGap(ctx: StoryContext, slow: Trip, fast: Trip, speed: Parameter, separate: boolean): StatementStory | undefined {
  const {units} = ctx
  const distance = slow.arrival.at
  if (slow.change || fast.change || !namedPositive(ctx,distance,units.quantity)) return
  const target = {param:speed.id}
  const advantage = speedAdvantage(slow.departure.rate,fast.departure.rate,target)
  if (!advantage || !namedPositive(ctx,advantage,units.rate)) return
  const difference = expr('sub',expr('div',distance,slow.departure.rate),expr('div',distance,fast.departure.rate))
  const equality = timeEquality(ctx,(left,right) =>
    sameScalar(left,difference) && namedPositive(ctx,right,units.time) ? right : undefined)
  if (!equality) return
  const duration = ctx.amount(equality.data,units.time)
  const story = result(ctx, [
    separate ? say('{{0}} и {{1}} проезжают один и тот же маршрут в двух отдельных заездах.',
      '{{0}} and {{1}} travel the same route in separate trials.', name(ctx,slow,true), name(ctx,fast))
      : startTogether(ctx,slow,fast),
    say('Каждый проезжает {{0}} с постоянной скоростью.', 'Each covers {{0}} at a constant speed.',
      ctx.amount(distance,units.quantity)),
    separate
      ? say('{{0}} едет на {{1}} быстрее и тратит на поездку на {{2}} меньше времени. Время каждого заезда отсчитывается от его старта.',
        '{{0}} travels {{1}} faster and takes {{2}} less time. Each trial is timed from its own departure.',
        name(ctx,fast,true), ctx.amount(advantage,units.rate), duration)
      : say('{{0}} едет на {{1}} быстрее и прибывает {{2}} на {{3}} раньше.',
        '{{0}} travels {{1}} faster and arrives {{2}} {{3}} earlier.',
        name(ctx,fast,true), ctx.amount(advantage,units.rate), atArrival(ctx,fast), duration),
    speedMeaning(ctx,speed,sameScalar(slow.departure.rate,target) ? slow : fast),
  ], equality.relation, speed)
  return {...story, includesRunSetup:separate}
}

function recoverDelay(ctx: StoryContext, planned: Trip, actual: Trip, speed: Parameter): StatementStory | undefined {
  const {units} = ctx
  const distance = planned.arrival.at
  const delay = actual.departure.start.minutes
  if (planned.change || actual.change || ctx.known(planned.departure.start.minutes,units.time)?.cmp(0) !== 0 ||
      !namedPositive(ctx,distance,units.quantity) || !namedPositive(ctx,planned.departure.rate,units.rate) ||
      !namedPositive(ctx,delay,units.time) || !sameScalar(actual.departure.rate,{param:speed.id})) return
  const plannedTime = expr('div',distance,planned.departure.rate)
  if (ctx.known(plannedTime,units.time)!.cmp(ctx.known(delay,units.time)!) <= 0) return
  const actualTime = expr('div',distance,actual.departure.rate)
  const equality = timeEquality(ctx,(left,right) => sameScalar(left,plannedTime) && operation(right,'add') &&
    (sameScalar(right.left,delay) && sameScalar(right.right,actualTime) ||
      sameScalar(right.left,actualTime) && sameScalar(right.right,delay)) ? true : undefined)
  if (!equality) return
  const story = result(ctx, [
    say('Сравнивают две поездки по одному маршруту длиной {{0}}. По плану весь путь проезжают с постоянной скоростью {{1}}.',
      'Two trips follow the same {{0}} route. The first is scheduled to run at a constant {{1}}.',
      ctx.amount(distance,units.quantity), ctx.stageRate(planned.actor,planned.departure,true)),
    say('Вторая поездка начинается на {{0}} позже, и в ней тоже едут с постоянной скоростью.',
      'The second trip starts {{0}} later and also proceeds at a constant speed.', ctx.amount(delay,units.time)),
    say('Моменты обоих прибытий отсчитывают от планового времени выезда. В обоих случаях {{0}} приезжают в одно и то же время.',
      'Both arrival times are measured from the scheduled departure. In both cases, arrival {{0}} is at the same time.', atArrival(ctx,planned)),
    speedMeaning(ctx,speed),
  ], equality.relation, speed)
  return {...story, includesRunSetup:true}
}

export function roadArrivalStory(ctx: StoryContext): StatementStory | undefined {
  const {scene, question, parameters, observations, eventFacts} = ctx.lesson
  if (scene.environment !== 'road' || scene.repeatRoute || velocitySceneUnits(scene) || scene.actors.length !== 2 ||
      observations?.length || eventFacts?.length || question.kind !== 'parameter') return
  const speed = parameters.find(p => p.id === question.paramId)
  if (!speed || speed.given || statementDirection(ctx.lesson,{param:speed.id},ctx.units.rate) !== 1 ||
      !unitConversion(speed.unit,ctx.units.rate)) return
  const first = trip(ctx,scene.actors[0]), second = trip(ctx,scene.actors[1])
  if (!first || !second || first.arrival !== second.arrival) return
  const separate = first.actor.trialId !== second.actor.trialId
  if (separate && (!first.actor.trialId || !second.actor.trialId)) return
  if ([first,second].every(item => ctx.known(item.departure.start.minutes,ctx.units.time)?.cmp(0) === 0)) {
    if (first.actor.name === second.actor.name) return
    return (!separate ? equalArrival(ctx,first,second,speed) ?? equalArrival(ctx,second,first,speed) : undefined)
      ?? travelTimeGap(ctx,first,second,speed,separate) ?? travelTimeGap(ctx,second,first,speed,separate)
  }
  if (separate) return recoverDelay(ctx,first,second,speed) ?? recoverDelay(ctx,second,first,speed)
}
