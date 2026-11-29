import { DomainError } from './errors'
import { minutesPerPeriod, type Lesson } from './model'
import { q, Rational, type RationalInput } from './rational'
import type { Frame, SceneEvent, Simulation } from './simulation'
import { resolveQuantity, sceneUnits } from './units'

/** The two stages form one cycle. Stop at the first forward contact even when
 * a full cycle would undo all the progress or move farther from the mark. */
export function repeatRouteMotion(lesson: Lesson) {
  const {scene, parameters} = lesson
  const spec = scene.repeatRoute!
  const units = sceneUnits(scene)
  const actor = scene.actors[0]
  if (scene.environment !== 'road' || scene.actors.length !== 1 || actor.stages.length !== 2)
    throw new DomainError('repeatRoute','repeatRoute')
  const [forward, back] = actor.stages
  if (forward.start.kind !== 'time' || back.start.kind !== 'afterPrevious' ||
      actor.stages.some(s => s.graph || s.docked)) throw new DomainError('repeatRoute','repeatRoute')
  const mark = scene.landmarks.find(m => m.id === spec.stopMarkId)!
  const initial = resolveQuantity(actor.initial,parameters,units.quantity)
  const target = resolveQuantity(mark.at,parameters,units.quantity)
  const start = resolveQuantity(forward.start.minutes,parameters,'min')
  const forwardTime = resolveQuantity(back.start.minutes,parameters,'min')
  const returnTime = resolveQuantity(spec.returnMinutes,parameters,'min')
  const forwardRate = resolveQuantity(forward.rate,parameters,units.rate)
  const backRate = resolveQuantity(back.rate,parameters,units.rate)
  if (start.cmp(0) !== 0 || forwardTime.cmp(0) <= 0 || returnTime.cmp(0) <= 0 ||
      forwardRate.cmp(0) <= 0 || backRate.cmp(0) > 0 || target.cmp(initial) <= 0)
    throw new DomainError('repeatRoute','repeatRoute')
  const period = minutesPerPeriod(scene.period)
  const advance = forwardRate.mul(forwardTime).div(period)
  const retreat = backRate.abs().mul(returnTime).div(period)
  const gain = advance.sub(retreat)
  const cycleTime = forwardTime.add(returnTime)
  const beyondFirstPeak = target.sub(initial).sub(advance)
  const completed = beyondFirstPeak.cmp(0) <= 0 ? q(0) : gain.cmp(0) <= 0 ? undefined
    : new Rational(-q(0).sub(beyondFirstPeak).div(gain).floor())
  const lastStart = completed?.mul(cycleTime)
  const remaining = completed && target.sub(initial.add(completed.mul(gain)))
  const finish = lastStart && remaining && lastStart.add(remaining.div(forwardRate).mul(period))

  function frameAt(time: Rational): Frame {
    const stopped = finish !== undefined && time.cmp(finish) >= 0
    const t = stopped ? finish : time
    const cycles = new Rational(t.div(cycleTime).floor())
    const phase = t.sub(cycles.mul(cycleTime))
    const returning = phase.cmp(forwardTime) >= 0
    const forwardPath = returning ? advance : forwardRate.mul(phase).div(period)
    const backPath = returning ? backRate.abs().mul(phase.sub(forwardTime)).div(period) : q(0)
    const position = initial.add(cycles.mul(gain)).add(forwardPath).sub(backPath)
    const distance = cycles.mul(advance.add(retreat)).add(forwardPath).add(backPath)
    return {time,actors:[{id:actor.id, position, distance, repeatStageId:stopped ? null : actor.stages[returning ? 1 : 0].id, rate:stopped ? q(0) : returning ? backRate : forwardRate}]}
  }
  return {actor, mark, initial, target, forwardTime, forwardRate, cycleTime, advance, retreat, gain, completed, lastStart, remaining, finish, frameAt}
}

export function compileRepeatRoute(lesson: Lesson): Simulation {
  const motion = repeatRouteMotion(lesson)
  const {scene} = lesson
  const duration = q(scene.duration)
  const until = motion.finish && motion.finish.cmp(duration) < 0 ? motion.finish : duration
  const lastCycle = until.div(motion.cycleTime).floor()
  const knots: Rational[] = []
  const events: SceneEvent[] = []
  const breaks = new Set<string>()
  const actor = motion.actor
  // At most 128 sampled cycles bracket the horizon. A skipped stretch has
  // no connecting line on the graph. Every cursor reading is still exact.
  const stride = lastCycle / 128n + 1n
  function cycle(index: bigint, gap: boolean) {
    const t = new Rational(index).mul(motion.cycleTime)
    if (gap) {
      // Close the preceding sampled cycle before lifting the pen.
      knots.push(new Rational(previous + 1n).mul(motion.cycleTime))
      breaks.add(t.toString())
    }
    for (const [i, at] of [t,t.add(motion.forwardTime)].entries()) {
      if (at.cmp(until) > 0 || (motion.finish && at.cmp(motion.finish) >= 0)) continue
      knots.push(at)
      const stageId = actor.stages[i].id
      events.push({id:stageId + '-' + index, actorId:actor.id, stageId, time:at})
    }
  }
  let previous = -1n
  for (let index = 0n; index <= lastCycle; index += stride) {
    cycle(index, index > previous + 1n)
    previous = index
  }
  if (previous < lastCycle) cycle(lastCycle,lastCycle > previous + 1n)
  if (knots.at(-1)?.cmp(until) !== 0) knots.push(until)
  if (until.cmp(duration) < 0) knots.push(duration)
  // Named stage measurements refer to the first occurrence of each stage.
  const observedFrames = new Map<string,Frame>()
  observedFrames.set(actor.stages[0].id,motion.frameAt(q(0)))
  if (!motion.finish || motion.finish.cmp(motion.forwardTime) > 0)
    observedFrames.set(actor.stages[1].id,motion.frameAt(motion.forwardTime))
  return {duration, extent:resolveQuantity(scene.extent,lesson.parameters,scene.unit), knots,
    events, observedFrames, unreached:actor.stages.filter(s => !observedFrames.has(s.id)).map(s => s.id),
    ...(breaks.size && {graphBreaks:breaks}),
    stateAt(input: RationalInput) {
      const time = q(input)
      if (time.cmp(0) < 0 || time.cmp(duration) > 0) throw new DomainError('outside',time.toString())
      return motion.frameAt(time)
    }}
}
