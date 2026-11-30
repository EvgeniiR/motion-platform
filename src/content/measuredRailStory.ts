import { DomainError } from '../domain/errors'
import { parameterDomain, parameterIds, type Actor, type Scalar } from '../domain/model'
import { q } from '../domain/rational'
import { unitConversion } from '../domain/units'
import { Contradiction, project, reader, Unproved, type Problem } from '../solver/facts'
import {
  measuredRailPassages, railFrontAtStart, railSectionContacts, railTrainsInitiallyTouch,
  type MeasuredTrain, type RailPassageMeasurement,
} from '../solver/railPassageProof'
import { statementDirection } from './statementNodes'
import { join, localPhrase as say, type Phrase, type StatementStory, type StoryContext } from './statementStory'

type ConstantTrain = MeasuredTrain & {length: {param: string}}

function isConstantTrain(actor: Actor): actor is ConstantTrain {
  return actor.glyph === 'train' && typeof actor.length === 'object' && 'param' in actor.length &&
    actor.stages.length === 1 && actor.stages[0].start.kind === 'time' && !actor.stages[0].graph && !actor.stages[0].docked
}

function magnitudeSource(value: Scalar): Scalar {
  return typeof value === 'object' && 'op' in value && value.op === 'sub' && value.left === '0' ? value.right : value
}

function speed(ctx: StoryContext, train: ConstantTrain): Phrase {
  const stage = train.stages[0]
  const given = magnitudeSource(stage.rate)
  return typeof given === 'object' && 'param' in given && given !== stage.rate
    ? ctx.amount(given, ctx.units.rate, true) : ctx.stageRate(train, stage, true)
}

function name(ctx: StoryContext, train: ConstantTrain): Phrase {
  return ctx.bind({kind: 'actor', actorId: train.id}, undefined, 'opening')
}

function sectionStory(ctx: StoryContext, problem: Problem, train: ConstantTrain, measurements: RailPassageMeasurement[]): Phrase[] | undefined {
  if (measurements.length !== 1 && measurements.length !== 2) return
  const direction = statementDirection(ctx.lesson, train.stages[0].rate, ctx.units.rate)
  if (!direction) return
  let nose = railFrontAtStart(problem, train, direction)
  if (!nose) return
  const length = reader(problem)(train.length, ctx.units.quantity)
  const covered = new Set<string>()
  const remaining = [...measurements]
  const passages: Phrase[] = []
  while (remaining.length) {
    const next = remaining.flatMap(measurement => {
      const contacts = railSectionContacts(problem, nose!, measurement.span, direction)
      return contacts && !covered.has(contacts.entry.id) && !covered.has(contacts.exit.id) ? [{measurement, contacts}] : []
    })
    if (next.length !== 1) return
    const [{measurement, contacts}] = next
    remaining.splice(remaining.indexOf(measurement), 1)
    covered.add(contacts.entry.id)
    covered.add(contacts.exit.id)
    nose = contacts.far.plus(length.times(q(direction)))
    const time = ctx.amount(measurement.timeSource, 's')
    if (measurement.span.cmp(0) === 0) {
      if (measurements.length !== 1) return
      const mark = ctx.bind({kind: 'landmark', markId: contacts.entry.id, field: 'name'}, undefined, 'place')
      passages.push(say('Поезд проходит мимо отметки {{0}} за {{1}}. Время отсчитывают с момента, когда голова поезда поравнялась с отметкой, до момента, когда её миновал последний вагон.',
        'The train passes marker {{0}} in {{1}}. Timing starts when the front reaches the marker and ends when the last carriage clears it.', mark, time))
      continue
    }
    passages.push(say('Участок длиной {{0}} поезд проходит полностью за {{1}}.',
      'The train clears a {{0}} section in {{1}}.', ctx.amount(measurement.spanSource, 'm'), time))
  }
  if (covered.size !== ctx.lesson.scene.landmarks.length) return

  const rate = ctx.known(train.stages[0].rate, ctx.units.rate)
  const opening = rate ? say('{{0}} движется с постоянной скоростью {{1}}.', '{{0}} travels at a constant speed of {{1}}.', name(ctx, train), speed(ctx, train))
    : say('{{0}} движется с постоянной скоростью.', '{{0}} travels at a constant speed.', name(ctx, train))
  if (measurements[0].span.cmp(0) > 0) passages.push(say(
    'Время считают от въезда головы поезда на участок до выхода последнего вагона.',
    'Timing starts when the front enters the section and ends when the last carriage clears it.'))
  return [opening, join(passages, ' ')]
}

function crossingStory(ctx: StoryContext, problem: Problem, train: ConstantTrain, other: ConstantTrain, measurements: RailPassageMeasurement[]): Phrase[] | undefined {
  const {scene} = ctx.lesson
  if (measurements.length !== 1 || measurements[0].span.cmp(0) <= 0 || scene.landmarks.length || train.trialId !== other.trialId) return
  const firstRate = ctx.known(train.stages[0].rate, ctx.units.rate)
  const secondRate = ctx.known(other.stages[0].rate, ctx.units.rate)
  const firstDirection = firstRate?.cmp(0), secondDirection = secondRate?.cmp(0)
  if (!firstRate || !secondRate || !firstDirection || !secondDirection || firstRate.cmp(secondRate) === 0 ||
      !railFrontAtStart(problem, train, firstDirection) || !railFrontAtStart(problem, other, secondDirection) ||
      !railTrainsInitiallyTouch(problem, train, other, firstRate.cmp(secondRate))) return

  const opposed = firstDirection !== secondDirection
  const motion = opposed
    ? say('Два поезда идут навстречу друг другу по параллельным путям с постоянными скоростями.',
      'Two trains travel towards each other on parallel tracks at constant speeds.')
    : say('Два поезда идут в одном направлении по параллельным путям с постоянными скоростями.',
      'Two trains travel in the same direction on parallel tracks at constant speeds.')
  const details = say('{{0}} идёт со скоростью {{1}}. {{2}} идёт со скоростью {{3}}. Длина этого поезда — {{4}}.',
    '{{0}} travels at {{1}}. {{2}} travels at {{3}} and is {{4}} long.',
    name(ctx, train), speed(ctx, train), name(ctx, other), speed(ctx, other), ctx.amount(other.length, 'm'))
  const time = ctx.amount(measurements[0].timeSource, 's')
  const passage = opposed
    ? say('С момента, когда головы поездов поравнялись, до момента, когда поравнялись их хвосты, прошло {{0}}.',
      'It takes {{0}} from the moment the fronts draw level to the moment the rears draw level.', time)
    : say('Обгон занял {{0}}. В начале обгона голова более быстрого поезда поравнялась с хвостом более медленного. В конце обгона хвост быстрого поезда поравнялся с головой медленного.',
      'The overtake takes {{0}}. It starts when the front of the faster train reaches the rear of the slower train and ends when its rear clears the front of the slower train.', time)
  return [join([motion, details], ' '), passage]
}

/** Decode the measured timing equations without substituting an illustration value. */
export function measuredRailStory(ctx: StoryContext): StatementStory | undefined {
  const {lesson, units, bind, domainText} = ctx
  const {scene, question} = lesson
  if (question.kind !== 'parameter' || scene.actors.length < 1 || scene.actors.length > 2 ||
      !scene.actors.every(isConstantTrain) || !lesson.relations?.length || !unitConversion(scene.unit, 'm')) return
  const train = scene.actors.find(actor => actor.length.param === question.paramId) ?? scene.actors[0]
  const other = scene.actors.find(actor => actor !== train)
  const askedLength = train.length.param === question.paramId
  const askedRate = parameterIds(train.stages[0].rate).includes(question.paramId)
  if ((!askedLength && (!askedRate || other)) || ctx.known(train.length, units.quantity) ||
      (other && ctx.known(other.length, units.quantity)?.cmp(0) !== 1)) return
  try {
    const problem = project(lesson)
    const measurements = measuredRailPassages(problem, train, other)
    const rateParameters = new Set(scene.actors.flatMap(actor => parameterIds(actor.stages[0].rate)))
    if (measurements.some(measurement => {
      const used = parameterIds(measurement.rateSource)
      const span = measurement.spanSource
      return used.length !== rateParameters.size || used.some(id => !rateParameters.has(id)) ||
        (typeof span === 'object' && !('param' in span))
    })) return
    const facts = other ? crossingStory(ctx, problem, train, other, measurements) : sectionStory(ctx, problem, train, measurements)
    if (!facts) return

    const measuredIds = new Set(measurements.map(measurement => measurement.relation.id))
    const remaining = lesson.relations.filter(relation => relation.label || !measuredIds.has(relation.id))
    const encodedPositive = new Set([train.length.param])
    const movingRate = train.stages[0].rate
    if (typeof movingRate === 'object' && 'param' in movingRate) encodedPositive.add(movingRate.param)
    const bounds = lesson.parameters.filter(parameter => {
      const domain = parameterDomain(parameter)
      return !encodedPositive.has(parameter.id) || !domain?.minExclusive || domain.min !== '0' || domain.max !== undefined || domain.integer
    })
    return {facts: [...facts, join(bounds.map(domainText), ' '), join(remaining.map(relation => bind({kind: 'relation', relationId: relation.id})), ' ')],
      includesBounds: true, includesRelations: true}
  } catch (error) {
    if (!(error instanceof DomainError || error instanceof Contradiction || error instanceof Unproved || error instanceof RangeError)) throw error
  }
}
