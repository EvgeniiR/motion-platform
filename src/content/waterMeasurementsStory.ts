import { parameterDomain, sameScalar, type EventFact, type Parameter, type Scalar, type Stage } from '../domain/model'
import { q } from '../domain/rational'
import { unitConversion } from '../domain/units'
import { catalogQuantityLabel } from './statementNames'
import { join, localPhrase as say, type Phrase, type StatementStory, type StoryContext } from './statementStory'

type ParameterSource = Extract<Scalar, {param: string}>
type Elapsed = Extract<EventFact, {kind: 'elapsed'}>

function parameterSource(value: Scalar): value is ParameterSource {
  return typeof value === 'object' && 'param' in value
}

function nonnegative(parameter: Parameter): boolean {
  const min = parameterDomain(parameter)?.min
  return min !== undefined && q(min).cmp(0) >= 0
}

function measuredTime(ctx: StoryContext, source: Scalar) {
  if (parameterSource(source) && ctx.known(source, ctx.units.time)?.cmp(0) === 1) return source
}

function legTime(fact: EventFact, start: Stage, end: Stage): fact is Elapsed {
  return fact.kind === 'elapsed' && fact.fromStageId === start.id && fact.toStageId === end.id
}

/** The event fact supplies upstream time as downstream time plus a measured offset. */
function timeDifference(ctx: StoryContext, fact: Elapsed, distance: Scalar, own: ParameterSource, current: ParameterSource) {
  const downstreamTime: Scalar = {op: 'div', left: distance, right: {op: 'add', left: own, right: current}}
  const equivalent: Scalar = {op: 'div', left: distance, right: {op: 'add', left: current, right: own}}
  const sum = fact.minutes
  if (typeof sum !== 'object' || !('op' in sum) || sum.op !== 'add') return
  const matchesTime = (term: Scalar) => sameScalar(term, downstreamTime) || sameScalar(term, equivalent)
  if (matchesTime(sum.left)) return measuredTime(ctx, sum.right)
  if (matchesTime(sum.right)) return measuredTime(ctx, sum.left)
}

function retainedBounds(ctx: StoryContext, own: Parameter, current: Parameter): Phrase {
  const domains = ctx.lesson.parameters.flatMap(parameter => {
    const domain = parameterDomain(parameter)
    if (!domain) return []
    // The magnitudes in the trip already imply these lower bounds.
    if ((parameter === own || parameter === current) && domain.min !== undefined && q(domain.min).cmp(0) === 0 &&
        domain.max === undefined && !domain.integer) return []
    const bound = ctx.domainText(parameter)
    if (parameter.given || (parameter !== own && parameter !== current)) return [bound]
    const label = ctx.bind({kind: 'parameter', paramId: parameter.id, field: 'label'})
    const meaning = parameter === own
      ? say('Собственную скорость судна обозначим {{0}}.', 'Let {{0}} denote the boat’s still-water speed.', label)
      : say('Скорость течения обозначим {{0}}.', 'Let {{0}} denote the current speed.', label)
    return [meaning, bound]
  })
  return join(domains, ' ')
}

export function waterMeasurementsStory(ctx: StoryContext): StatementStory | undefined {
  const {lesson, units, bind, amount, known} = ctx
  const {scene, question, eventFacts} = lesson
  if (scene.environment !== 'river' || scene.repeatRoute || scene.actors.length !== 1 || scene.landmarks.length !== 2 ||
      question.kind !== 'parameter' || lesson.relations?.length || lesson.observations?.length ||
      !eventFacts || (eventFacts.length !== 1 && eventFacts.length !== 2) || !unitConversion(scene.unit, 'm')) return
  const [boat] = scene.actors
  if (boat.glyph !== 'boat' || boat.current !== undefined || boat.trialId !== undefined || boat.length !== undefined ||
      boat.stages.length !== 3 || boat.stages.some(stage => stage.graph)) return
  const [departure, turn, finish] = boat.stages
  if (departure.docked || turn.docked || !finish.docked || departure.start.kind !== 'time' ||
      !sameScalar(departure.start.minutes, '0') || turn.start.kind !== 'reaches' || finish.start.kind !== 'reaches' ||
      turn.start.actorId !== boat.id || finish.start.actorId !== boat.id) return

  const home = finish.start.markId
  const upstream = scene.landmarks.find(mark => sameScalar(mark.at, '0'))
  const downstream = scene.landmarks.find(mark => mark !== upstream)
  if (!upstream || !downstream || (typeof downstream.at !== 'string' && !parameterSource(downstream.at)) ||
      known(downstream.at, units.quantity)?.cmp(0) !== 1 || home === turn.start.markId ||
      !scene.landmarks.some(mark => mark.id === home && sameScalar(mark.at, boat.initial))) return
  const downstreamFirst = turn.start.markId === downstream.id
  if (!downstreamFirst && turn.start.markId !== upstream.id) return
  const own = downstreamFirst ? departure.rate : turn.rate
  const reverseRate = downstreamFirst ? turn.rate : departure.rate
  const flow = scene.current ?? '0'
  if (!parameterSource(own) || !parameterSource(flow) || own.param === flow.param ||
      !sameScalar(reverseRate, {op: 'sub', left: '0', right: own})) return

  const engine = lesson.parameters.find(parameter => parameter.id === own.param)
  const current = lesson.parameters.find(parameter => parameter.id === flow.param)
  const target = [engine, current].find(parameter => parameter?.id === question.paramId)
  if (!engine || !current || !target || target.given || current.given || !nonnegative(current) ||
      !unitConversion(engine.unit, units.rate) || !unitConversion(current.unit, units.rate)) return

  const distance = amount(downstream.at, units.quantity, false, {kind: 'landmark', markId: downstream.id, field: 'coordinate'})
  const opening = say('Между двумя причалами {{0}} по реке.', 'The two piers are {{0}} apart along the river.', distance)
  const name = bind({kind: 'actor', actorId: boat.id}, undefined, 'opening')
  const start = bind({kind: 'landmark', markId: downstreamFirst ? upstream.id : downstream.id, field: 'name'}, undefined, 'fromPlace')
  const destination = bind({kind: 'landmark', markId: downstreamFirst ? downstream.id : upstream.id, field: 'name'}, undefined, 'towardsPlace')
  const outward = eventFacts.find(fact => legTime(fact, departure, turn))
  if (!outward) return

  let description: Phrase
  if (eventFacts.length === 2 && !engine.given) {
    const homeward = eventFacts.find(fact => legTime(fact, turn, finish))
    const first = measuredTime(ctx, outward.minutes)
    const second = homeward && measuredTime(ctx, homeward.minutes)
    if (!first || !second || known(first, units.time)!.cmp(known(second, units.time)!) !== (downstreamFirst ? -1 : 1)) return
    description = downstreamFirst
      ? say('{{0}} идёт {{1}} {{2}} по течению за {{3}} и возвращается против течения за {{4}}.',
        '{{0}} travels downstream {{1}} {{2}} in {{3}} and returns upstream in {{4}}.',
        name, start, destination, amount(first, units.time), amount(second, units.time))
      : say('{{0}} идёт {{1}} {{2}} против течения за {{3}} и возвращается по течению за {{4}}.',
        '{{0}} travels upstream {{1}} {{2}} in {{3}} and returns downstream in {{4}}.',
        name, start, destination, amount(first, units.time), amount(second, units.time))
    description = join([description, say('Собственная скорость судна одинакова в обе стороны. Скорость течения постоянна.',
      'The boat has the same still-water speed on both legs. The current speed is constant.')], ' ')
  } else if (eventFacts.length === 1 && !downstreamFirst && known(own, units.rate)?.cmp(0) === 1) {
    const difference = timeDifference(ctx, outward, downstream.at, own, flow)
    if (!difference) return
    description = say('{{0}} идёт {{1}} {{2}} против течения и возвращается по течению. Собственная скорость судна на всём пути составляет {{3}}. Скорость течения постоянна. Против течения путь занимает на {{4}} больше времени, чем по течению.',
      '{{0}} travels upstream {{1}} {{2}} and returns downstream. The boat keeps a still-water speed of {{3}} throughout, and the current speed is constant. The upstream leg takes {{4}} longer than the downstream leg.',
      name, start, destination, amount(own, units.rate), amount(difference, units.time))
  } else return

  const unit = bind({kind: 'parameter', paramId: target.id, field: 'unit'})
  const questionText = catalogQuantityLabel(lesson, target.id, target.label) ? undefined
    : target === current ? say('Найдите скорость течения ({{0}}).', 'Find the current speed ({{0}}).', unit)
    : say('Найдите собственную скорость судна ({{0}}).', 'Find the boat’s still-water speed ({{0}}).', unit)
  return {
    facts: [join([opening, description], ' '), retainedBounds(ctx, engine, current)],
    includesEventFacts: true,
    includesBounds: true,
    question: questionText,
  }
}
