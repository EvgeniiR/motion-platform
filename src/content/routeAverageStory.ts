import { parameterDomain, sameScalar, type Actor, type Parameter, type Relation, type Scalar, type Stage } from '../domain/model'
import { q } from '../domain/rational'
import { unitConversion } from '../domain/units'
import { velocitySceneUnits } from '../domain/velocityScene'
import { join, localPhrase as say, type Phrase, type StoryContext, type StatementStory } from './statementStory'

type RouteUnit = 'time' | 'distance'
type Leg = { stage: Stage; size: Scalar; moving: boolean }
type Reference = Extract<Scalar, {param: string}>

const zero = (value: Scalar) => typeof value === 'string' && q(value).cmp(0) === 0
const add = (left: Scalar, right: Scalar): Scalar => zero(left) ? right : {op:'add', left, right}
const ref = (value: Scalar): value is Reference => typeof value === 'object' && 'param' in value

/** Recover a separately editable leg size from successive cumulative fields. */
function increment(previous: Scalar, next: Scalar, direction: -1 | 1): Scalar | undefined {
  if (direction === 1 && zero(previous)) return next
  if (typeof next === 'object' && 'op' in next && next.op === (direction === 1 ? 'add' : 'sub') &&
      sameScalar(previous, next.left)) return next.right
}

function legs(ctx: StoryContext, actor: Actor, mode: RouteUnit, direction: -1 | 1): Leg[] | undefined {
  let current: Scalar = mode === 'time' ? '0' : actor.initial
  const result: Leg[] = []
  for (const [index, stage] of actor.stages.slice(0,-1).entries()) {
    const moving = ctx.known(stage.rate, ctx.units.rate)?.cmp(0) !== 0
    const start = actor.stages[index + 1].start
    if (start.kind === 'afterPrevious' && (mode === 'time' || !moving)) {
      result.push({stage, size:start.minutes, moving})
      if (mode === 'time') current = add(current, start.minutes)
      continue
    }
    const end = mode === 'time' && start.kind === 'time' ? start.minutes
      : mode === 'distance' && moving && start.kind === 'reaches' && start.actorId === actor.id
        ? ctx.lesson.scene.landmarks.find(mark => mark.id === start.markId)?.at : undefined
    if (end === undefined) return
    const size = increment(current, end, direction)
    if (size === undefined) return
    result.push({stage, size, moving})
    current = end
  }
  return result
}

function positiveScale(ctx: StoryContext, value: Scalar, unit: string): Parameter | undefined {
  if (!ref(value)) return
  const parameter = ctx.lesson.parameters.find(p => p.id === value.param)
  if (!parameter || parameter.given || !unitConversion(parameter.unit, unit)) return
  const {min, minExclusive} = parameterDomain(parameter) ?? {}
  if (min !== undefined && (q(min).cmp(0) > 0 || (q(min).cmp(0) === 0 && minExclusive))) return parameter
}

function scaledSize(ctx: StoryContext, value: Scalar, unit: string) {
  if (typeof value !== 'object' || !('op' in value) || value.op !== 'mul') return
  const right = positiveScale(ctx, value.right, unit)
  if (right) return {scale:right, share:value.left}
  const left = positiveScale(ctx, value.left, unit)
  if (left) return {scale:left, share:value.right}
}

function shareIdentity(relation: Relation, shares: Reference[]): boolean {
  if (relation.label || unitConversion(relation.unit, '1')?.cmp(1) !== 0) return false
  const sum = shares.reduce<Scalar>(add, '0')
  const one = (value: Scalar) => typeof value === 'string' && q(value).cmp(1) === 0
  return one(relation.right) && sameScalar(sum, relation.left) ||
    one(relation.left) && sameScalar(sum, relation.right)
}

function namedMagnitude(ctx: StoryContext, source: Scalar, unit: string) {
  if (!ref(source)) return
  const parameter = ctx.lesson.parameters.find(p => p.id === source.param)
  if (parameter?.unit && !unitConversion(parameter.unit, unit)) return
  const value = ctx.known(source, unit)
  return value?.cmp(0) === 1 ? value : undefined
}

function keepScaleBounds(ctx: StoryContext, story: StatementStory, scale: Parameter): void {
  // A positive scale follows from the positive lengths or times of the legs.
  // Keep narrower and integer constraints as stated premises.
  const domain = parameterDomain(scale)
  if (domain?.min === undefined || q(domain.min).cmp(0) !== 0 || !domain.minExclusive ||
      domain.max !== undefined || domain.integer) return
  story.includesBounds = true
  story.facts.push(join(ctx.lesson.parameters.filter(p => p !== scale).map(ctx.domainText), ' '))
}

function namedLegStory(ctx: StoryContext, actor: Actor, mode: RouteUnit, schedule: Leg[]): StatementStory | undefined {
  const unit = mode === 'time' ? ctx.units.time : ctx.units.quantity
  const scales = schedule.map(leg => leg.moving ? scaledSize(ctx, leg.size, unit) : undefined)
  const scale = scales.find(size => size !== undefined)?.scale
  const shares: Reference[] = []
  if (scale) {
    // Time shares are of the full trip only when there are no intervening rests.
    if (mode === 'time' && schedule.some(leg => !leg.moving)) return
    let totalShare = q(0)
    for (const [index, leg] of schedule.entries()) {
      if (!leg.moving) continue
      const size = scales[index]
      if (!size || size.scale !== scale || !ref(size.share)) return
      const share = namedMagnitude(ctx, size.share, '1')
      if (!share) return
      totalShare = totalShare.add(share)
      shares.push(size.share)
    }
    if (totalShare.cmp(1) !== 0) return
  }
  const sections: Phrase[] = []
  for (const [index, leg] of schedule.entries()) {
    const share = scales[index]?.share
    const source = share ?? leg.size
    const sizeUnit = share ? '1' : leg.moving ? unit : ctx.units.time
    if (!share && !namedMagnitude(ctx, source, sizeUnit)) return
    const size = ctx.amount(source, sizeUnit)
    if (!leg.moving) {
      sections.push(say('Остановка длится {{0}}.', 'The stop lasts {{0}}.', size))
      continue
    }
    const speed = ctx.stageRate(actor, leg.stage, true)
    const ordinal = index === 0 ? say('На первом участке', 'On the first leg')
      : index === schedule.length - 1 ? say('На последнем участке', 'On the last leg') : say('На следующем участке', 'On the next leg')
    const quantity = !share ? size : mode === 'distance'
      ? say('{{0}} всего пути', '{{0}} of the total distance', size)
      : say('{{0}} всего времени', '{{0}} of the total time', size)
    sections.push(mode === 'time'
      ? say('{{0}} движение длится {{2}} при скорости {{1}}.',
        '{{0}}, the speed is {{1}} for {{2}}.', ordinal, speed, quantity)
      : say('{{0}} проходит {{2}} со скоростью {{1}}.',
        '{{0}}, the speed is {{1}} over {{2}}.', ordinal, speed, quantity))
  }
  const story: StatementStory = {facts:[join([departure(ctx, actor), ...sections], ' ')]}
  if (scale) {
    keepScaleBounds(ctx, story, scale)
    const relations = ctx.lesson.relations ?? []
    story.includesRelations = true
    story.facts.push(join(relations.filter(relation => !shareIdentity(relation, shares)).map(relation =>
      ctx.bind({kind:'relation', relationId:relation.id})), ' '))
  }
  return story
}

/** Marks at successive multiples of one unknown length describe equal legs. */
function equalLegStory(ctx: StoryContext, actor: Actor): StatementStory | undefined {
  if (!zero(actor.initial)) return
  let scale: Parameter | undefined
  const speeds: Phrase[] = []
  for (const [index, stage] of actor.stages.slice(0,-1).entries()) {
    const start = actor.stages[index + 1].start
    if (start.kind !== 'reaches' || start.actorId !== actor.id ||
        ctx.known(stage.rate, ctx.units.rate)?.cmp(0) !== 1) return
    const mark = ctx.lesson.scene.landmarks.find(m => m.id === start.markId)
    const size = mark && scaledSize(ctx, mark.at, ctx.units.quantity)
    if (!size || typeof size.share !== 'string' || q(size.share).cmp(index + 1) !== 0 ||
        (scale && scale !== size.scale)) return
    scale = size.scale
    speeds.push(ctx.stageRate(actor, stage, true))
  }
  if (!scale) return
  const facts = say('Маршрут состоит из {{0}} равных по длине участков. Скорости по порядку — {{1}}.',
    'The route has {{0}} legs of equal length. The speeds, in order, are {{1}}.',
    String(speeds.length), join(speeds, ', '))
  const story: StatementStory = {facts:[join([departure(ctx, actor), facts], ' ')]}
  keepScaleBounds(ctx, story, scale)
  return story
}

function departure(ctx: StoryContext, actor: Actor): Phrase {
  return say('{{0}} движется по прямой дороге.', '{{0}} travels along a straight road.',
    ctx.bind({kind:'actor', actorId:actor.id}, undefined, 'opening'))
}

/** Keep live clock readings when a duration has no separate source. */
function knownClockStory(ctx: StoryContext, actor: Actor): StatementStory | undefined {
  let previous = q(-1)
  const sections: Phrase[] = [departure(ctx, actor)]
  for (const [index, stage] of actor.stages.entries()) {
    if (stage.start.kind !== 'time' && stage.start.kind !== 'afterPrevious') return
    const minutes = ctx.known(stage.start.minutes, ctx.units.time)
    if (!minutes) return
    const time = stage.start.kind === 'time' ? minutes : previous.add(minutes)
    if (time.cmp(previous) <= 0) return
    previous = time
    const when = ctx.bind({kind:'stage', actorId:actor.id, stageId:stage.id, field:'start'}, undefined, 'opening')
    const stopped = ctx.known(stage.rate, ctx.units.rate)?.cmp(0) === 0
    if (stopped) sections.push(index === actor.stages.length - 1
      ? say('{{0}} движение заканчивается.', '{{0}} the trip ends.', when)
      : say('{{0}} начинается остановка.', '{{0}} there is a stop.', when))
    else sections.push(say('{{0}} скорость составляет {{1}}.',
      '{{0}} the speed is {{1}}.', when, ctx.stageRate(actor, stage, true)))
  }
  return {facts:[join(sections, ' ')]}
}

export function routeAverageStory(ctx: StoryContext): StatementStory | undefined {
  const {scene, question, observations, eventFacts} = ctx.lesson
  if (scene.environment !== 'road' || scene.repeatRoute || velocitySceneUnits(scene) || scene.actors.length !== 1 ||
      observations?.length || eventFacts?.length || question.kind !== 'averageSpeed' || !('toStageId' in question) ||
      ctx.known(question.fromMinutes, ctx.units.time)?.cmp(0) !== 0) return
  const [actor] = scene.actors
  const first = actor.stages[0], last = actor.stages.at(-1)
  if (actor.id !== question.actorId || actor.trialId !== undefined || actor.length !== undefined || !first ||
      first.start.kind !== 'time' || ctx.known(first.start.minutes, ctx.units.time)?.cmp(0) !== 0 ||
      last?.id !== question.toStageId || actor.stages.some(stage => stage.graph || stage.docked)) return
  const signs = actor.stages.map(stage => ctx.known(stage.rate, ctx.units.rate)?.cmp(0))
  const direction = signs[0]
  if (!direction || signs.at(-1) !== 0 || signs.some(sign => sign !== 0 && sign !== direction) ||
      signs.filter(sign => sign === direction).length < 2) return
  for (const mode of ['distance','time'] as const) {
    const schedule = legs(ctx, actor, mode, mode === 'distance' ? direction : 1)
    const story = schedule && namedLegStory(ctx, actor, mode, schedule)
    if (story) return story
  }
  return equalLegStory(ctx, actor) ?? knownClockStory(ctx, actor)
}
