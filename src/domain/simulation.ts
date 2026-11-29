import { observedStageIds } from './eventFacts'
import { DomainError } from './errors'
import { riverCurrent, isAccumulation, isCyclic, minutesPerPeriod, shoreRate, type Lesson, type Scalar } from './model'
import { q, type Rational, type RationalInput } from './rational'
import { minutesToStock, tankStock } from './stock'
import { resolveQuantity, sceneUnits } from './units'
import { isMeasuredTrain, trainLeftEnd } from './train'
import { validateLesson } from './validation'

import { compileRepeatRoute } from './repeatRoute'

export { resolveScalar } from './model'

export interface SceneEvent {id: string; time: Rational; actorId: string; stageId: string}
export type WaterMotion = 'waiting' | 'moored' | 'afloat'
export type WorkActivity = 'waiting' | 'paused' | 'adding' | 'removing' | 'complete'
export interface ActorFrame {
  /** Current phase of a repeating two-stage journey, null after stopping. */
  repeatStageId?: string | null
  current?: Rational
  workActivity?: WorkActivity
  waterMotion?: WaterMotion
  id: string
  position: Rational
  distance: Rational
  rate: Rational
  leftEnd?: Rational
}
export function velocityThroughWater(actor: ActorFrame, current: Rational): Rational | undefined {
  return actor.waterMotion && actor.waterMotion !== 'waiting' ? actor.rate.sub(actor.current ?? current) : undefined
}

export interface StockBoundary {
  time: Rational
  kind: 'order-complete' | 'tank-full' | 'tank-empty'
}
export interface TankFlow { retained: Rational; overflow: Rational; dry: boolean }
export interface Frame {time: Rational; actors: ActorFrame[]; stock?: Rational; orderComplete?: true; tankFlow?: TankFlow; current?: Rational}
export interface Simulation {
  duration: Rational
  extent: Rational
  /** Frames required by named stage observations, including starts beyond playback. */
  observedFrames?: ReadonlyMap<string, Frame>
  events: SceneEvent[]
  /** Stages that can never start, including dependent successors. */
  unreached: readonly string[]
  stockBoundaries?: readonly StockBoundary[]
  /** Piecewise-linear boundaries, including stock contact with a physical bound. */
  knots: readonly Rational[]
  /** Restart the plotted line here when cycles exceed the display resolution. */
  graphBreaks?: ReadonlySet<string>
  stateAt(time: RationalInput): Frame
}

type RuleStart =
  | {kind: 'time'; time: Rational}
  | {kind: 'afterPrevious'; minutes: Rational}
  | {kind: 'distance'; actor: number; target: Rational}
  | {kind: 'reaches'; actor: number; target: Rational}
interface Rule {id: string; start: RuleStart; rate: Rational; docked?: boolean}
interface Segment {frame: Frame; netRate: Rational}
const zero = q(0)

/** Return the first instant of occupancy while this trigger is armed. Remaining
 * candidates are recalculated whenever another rule changes a velocity.
 */
function candidate(rule: Rule, frame: Frame, period: number, previous: SceneEvent | undefined, circumference?: Rational): Rational | undefined {
  const trigger = rule.start
  if (trigger.kind === 'afterPrevious') return previous?.time.add(trigger.minutes)
  if (trigger.kind === 'time') {
    if (trigger.time.cmp(frame.time) < 0) throw new DomainError('missed', rule.id)
    return trigger.time
  }

  const actor = frame.actors[trigger.actor]
  let delta: Rational
  let rate: Rational
  if (trigger.kind === 'distance') {
    delta = trigger.target.sub(actor.distance)
    if (delta.cmp(0) < 0) throw new DomainError('missed', rule.id)
    rate = actor.rate.abs()
  } else {
    delta = trigger.target.sub(actor.position)
    rate = actor.rate
    if (circumference) {
      delta = rate.cmp(0) < 0
        ? zero.sub(zero.sub(delta).mod(circumference))
        : delta.mod(circumference)
    }
  }

  if (delta.cmp(0) === 0) return frame.time
  if (rate.cmp(0) === 0 || rate.cmp(0) !== delta.cmp(0)) return undefined
  return frame.time.add(delta.div(rate).mul(period))
}

export function compileScene(lesson: Lesson): Simulation {
  validateLesson(lesson)
  if (lesson.scene.repeatRoute) return compileRepeatRoute(lesson)
  const { scene, parameters } = lesson
  const units = sceneUnits(scene)
  const value = (scalar: Scalar, unit: string) => resolveQuantity(scalar, parameters, unit)
  const period = minutesPerPeriod(scene.period)
  const current = value(scene.current ?? '0', units.rate)
  const currents = scene.actors.map(actor => value(riverCurrent(scene, actor), units.rate))
  const duration = q(scene.duration)
  const extent = value(scene.extent, units.quantity)
  const water = scene.environment === 'river' || scene.environment === 'lake'
  const tank = scene.environment === 'tank'
  const sharedStock = isAccumulation(scene.environment) && !scene.independentStocks
  const circumference = isCyclic(scene.environment) ? extent : undefined
  const actorIndex = new Map(scene.actors.map((actor, i) => [actor.id, i]))
  const marks = new Map(scene.landmarks.map(mark => [mark.id, value(mark.at, units.quantity)]))

  const rules: Rule[][] = scene.actors.map((actor, index) => actor.stages.map(stage => {
    const trigger = stage.start
    let start: RuleStart
    if (trigger.kind === 'time') start = { kind: 'time', time: value(trigger.minutes, units.time) }
    else if (trigger.kind === 'afterPrevious') start = {kind:'afterPrevious', minutes:value(trigger.minutes, units.time)}
    else {
      const ref = actorIndex.get(trigger.actorId)!
      start = trigger.kind === 'distance'
        ? {kind: 'distance', actor: ref, target: value(trigger.distance, units.quantity)}
        : {kind: 'reaches', actor: ref, target: marks.get(trigger.markId)!}
    }
    return {id: stage.id, start, docked: stage.docked, rate: shoreRate(scene.environment, value(stage.rate, units.rate), currents[index], stage.docked)}
  }))

  function segment(frame: Frame): Segment {
    const netRate = sharedStock ? frame.actors.reduce((sum, actor) => sum.add(actor.rate), zero) : zero
    return {frame, netRate}
  }

  function project(start: Segment, time: Rational): Frame {
    const from = start.frame
    const elapsed = time.sub(from.time).div(period)
    const frame: Frame = {
      time,
      ...(water && {current}),
      ...(from.orderComplete && {orderComplete:true as const}),
      actors: from.actors.map(actor => {
        const change = actor.rate.mul(elapsed)
        return {
          ...actor,
          position: actor.position.add(change),
          ...(actor.leftEnd === undefined ? {} : {leftEnd: actor.leftEnd.add(change)}),
          distance: actor.distance.add(change.abs()),
        }
      }),
    }
    if (from.stock !== undefined) {
      const stock = from.stock.add(start.netRate.mul(elapsed))
      frame.stock = tank ? tankStock(stock, extent) : stock
      if (tank) {
        const spilling = frame.stock.cmp(extent) === 0 && start.netRate.cmp(0) > 0
        const dry = frame.stock.cmp(0) === 0 && start.netRate.cmp(0) < 0
        frame.tankFlow = {
          retained: spilling || dry ? zero : start.netRate,
          overflow: spilling ? start.netRate : zero,
          dry,
        }
      }
    }
    return frame
  }

  const initial: Frame = {
    time: zero,
    actors: scene.actors.map((actor, index) => {
      const position = value(actor.initial, units.quantity)
      const frame: ActorFrame = {id: actor.id, position, distance: zero, rate: zero}
      if (scene.environment === 'work') frame.workActivity = actor.stages.length ? 'waiting' : 'paused'
      if (water) frame.waterMotion = 'waiting'
      if (actor.current !== undefined) frame.current = currents[index]
      if (actor.length !== undefined && (isMeasuredTrain(scene.environment, actor) || (water && actor.glyph === 'boat')))
        frame.leftEnd = trainLeftEnd(position, value(actor.length, units.quantity))
      return frame
    }),
  }
  if (sharedStock) initial.stock = value(scene.initialStock ?? '0', units.quantity)
  let active = segment(initial)
  const segments: Segment[] = [active]
  const events: SceneEvent[] = []
  const watched = new Set(lesson.eventFacts?.flatMap(observedStageIds))
  const observedFrames = new Map<string, Frame>()
  const next = rules.map(() => 0)
  const lastSwitch = rules.map((): SceneEvent | undefined => undefined)
  const stockBoundaries: StockBoundary[] = []
  while (true) {
    let earliest: Rational | undefined
    const batch: number[] = []
    for (let i = 0; i < rules.length; i++) {
      const rule = rules[i][next[i]]
      if (!rule) continue
      const time = candidate(rule, active.frame, period, lastSwitch[i], circumference)
      if (!time || (earliest && time.cmp(earliest) > 0)) continue
      if (!earliest || time.cmp(earliest) < 0) {
        earliest = time
        batch.length = 0
      }
      batch.push(i)
    }
    if (scene.finiteWork) {
      const wait = minutesToStock(active.frame.stock!, extent, active.netRate, period)
      const completion = wait && active.frame.time.add(wait)
      if (completion && (!earliest || completion.cmp(earliest) <= 0)) {
        if (completion.cmp(duration) <= 0) {
          const frame = project(active, completion)
          frame.orderComplete = true
          for (const actor of frame.actors) {
            actor.rate = zero
            actor.workActivity = 'complete'
          }
          if (segments.at(-1)!.frame.time.cmp(completion) === 0) segments.pop()
          segments.push(segment(frame))
          stockBoundaries.push({time:completion, kind:'order-complete'})
        }
        break
      }
    }
    if (!earliest) break
    // Use one common pre-transition state for the entire batch. No actor reads
    // another actor's freshly assigned velocity at this instant.
    const frame = project(active, earliest)
    for (const i of batch) {
      const rule = rules[i][next[i]++]
      const previous = lastSwitch[i]
      if (rule.start.kind !== 'afterPrevious' && previous && previous.time.cmp(earliest) === 0 && frame.actors[i].rate.cmp(rule.rate) !== 0) {
        throw new DomainError('simultaneous', previous.stageId + ', ' + rule.id)
      }
      frame.actors[i].rate = rule.rate
      if (scene.environment === 'work') {
        const sign = rule.rate.cmp(0)
        frame.actors[i].workActivity = sign > 0 ? 'adding' : sign < 0 ? 'removing' : 'paused'
      }
      if (water) frame.actors[i].waterMotion = rule.docked ? 'moored' : 'afloat'
      const event = {id: rule.id, actorId: frame.actors[i].id, stageId: rule.id, time: earliest}
      lastSwitch[i] = event
      if (watched.has(rule.id)) observedFrames.set(rule.id, frame)
      if (earliest.cmp(duration) <= 0) events.push(event)
    }
    active = segment(frame)
    if (earliest.cmp(duration) <= 0) {
      if (segments[segments.length - 1].frame.time.cmp(earliest) === 0) segments.pop()
      segments.push(active)
    }
  }
  const knots: Rational[] = []
  for (let i = 0; i < segments.length; i++) {
    const {frame, netRate} = segments[i]
    knots.push(frame.time)
    if (!tank || frame.stock === undefined || netRate.cmp(0) === 0) continue
    const limit = netRate.cmp(0) > 0 ? extent : zero
    const wait = minutesToStock(frame.stock, limit, netRate, period)!
    const contact = frame.time.add(wait)
    const end = segments[i + 1]?.frame.time ?? duration
    if (contact.cmp(frame.time) > 0 && contact.cmp(end) <= 0) {
      stockBoundaries.push({time:contact, kind:limit.cmp(0) === 0 ? 'tank-empty' : 'tank-full'})
      if (contact.cmp(end) < 0) knots.push(contact)
    }
  }
  if (knots[knots.length - 1].cmp(duration) < 0) knots.push(duration)

  return {
    duration, extent, events, knots,
    ...(stockBoundaries.length && {stockBoundaries}),
    ...(watched.size && {observedFrames}),
    unreached: rules.flatMap((stages, i) => stages.slice(next[i]).map(stage => stage.id)),
    stateAt(input: RationalInput): Frame {
      const time = q(input)
      if (time.cmp(0) < 0 || time.cmp(duration) > 0) throw new DomainError('outside', time.toString())
      let lo = 0
      let hi = segments.length
      while (lo + 1 < hi) {
        const mid = Math.floor((lo + hi) / 2)
        if (segments[mid].frame.time.cmp(time) <= 0) lo = mid
        else hi = mid
      }
      return project(segments[lo], time)
    },
  }
}
