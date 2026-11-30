import { sameScalar, type Actor, type Lesson, type Relation, type Scalar } from './model'
import { otherFactor } from './ringOvertakes'
import type { Rational } from './rational'
import { sceneUnits, unitConversion } from './units'

type RaceSource = Pick<Lesson, 'scene' | 'relations' | 'eventFacts'>
type Formula = Extract<Scalar, {op: string}>
const op = (value: Scalar, operation: Formula['op']): value is Formula =>
  typeof value === 'object' && 'op' in value && value.op === operation
const formula = (op: Formula['op'], left: Scalar, right: Scalar): Formula => ({op,left,right})

/** The winner's finish T satisfies T(T + gap) = laps * pass * gap.
 * Evaluate at T = pass to establish the ordering from the givens. */
export function lapGainByFinish(laps: Rational, pass: Rational, gap: Rational): boolean {
  return laps.denominator === 1n && laps.cmp(1) > 0 && pass.cmp(0) > 0 && gap.cmp(0) > 0 &&
    pass.cmp(laps.sub(1).mul(gap)) <= 0
}

function raceParticipants(slow: Actor, fast: Actor) {
  const slowStart = slow.stages[0]?.start, fastStart = fast.stages[0]?.start
  if (slow === fast || !sameScalar(slow.initial, fast.initial) || slowStart?.kind !== 'time' || fastStart?.kind !== 'time' ||
      [slow, fast].some(actor => actor.trialId !== undefined || actor.length !== undefined || actor.stages.some(s => s.docked || s.graph))) return
  return {slow,fast,starts:[slowStart.minutes,fastStart.minutes]}
}

function matchingEquality(source: RaceSource, left: Scalar, right: Scalar, unit: string) {
  return source.relations?.find(relation => unitConversion(relation.unit,unit)?.cmp(1) === 0 &&
    ((sameScalar(left,relation.left) && sameScalar(right,relation.right)) || (sameScalar(left,relation.right) && sameScalar(right,relation.left))))
}

/** One observed lap gain, followed by two physical finish stages. */
export function stagedRingFinishSources(source: RaceSource, slow: Actor, fast: Actor) {
  const {scene} = source
  const course = raceParticipants(slow,fast)
  if (scene.environment !== 'ring' || !course || slow.stages.length !== 2 || fast.stages.length !== 3) return
  const [start, pass, finish] = fast.stages, [otherStart, otherFinish] = slow.stages
  if (pass.start.kind !== 'time' || finish.start.kind !== 'afterPrevious' ||
      !sameScalar(start.rate, pass.rate) || !op(start.rate,'div') || !op(start.rate.right,'add') ||
      !sameScalar(start.rate.right.left,pass.start.minutes) || !sameScalar(start.rate.right.right,finish.start.minutes) ||
      otherFinish.start.kind !== 'distance' || otherFinish.start.actorId !== slow.id || !sameScalar(otherFinish.start.distance,start.rate.left)) return
  const observed = source.eventFacts?.find(f => f.kind === 'elapsed' && f.fromStageId === finish.id && f.toStageId === otherFinish.id)
  if (!observed || observed.kind !== 'elapsed') return
  const slowerRate = formula('div', start.rate.left, formula('add',start.rate.right,observed.minutes))
  const units = sceneUnits(scene)
  const finishRelation = matchingEquality(source,otherStart.rate,slowerRate,units.rate)
  const gainRelation = matchingEquality(source,formula('mul',formula('sub',start.rate,slowerRate),pass.start.minutes),scene.extent,units.quantity)
  const laps = otherFactor(start.rate.left, scene.extent)
  if (!finishRelation || !gainRelation || laps === undefined) return
  return {...course,laps,passTime:pass.start.minutes,gap:observed.minutes,relations:[finishRelation,gainRelation],
    event:observed,remaining:finish.start.minutes,stopRates:[finish.rate,otherFinish.rate]}
}

/** The compact encoding states both finish times in the equality and uses the
 * lap gain to define the leader's speed. The first stop matches that course. */
export function compactRingFinishSources(source: RaceSource, relation: Relation, target: string, left: Scalar, right: Scalar) {
  const {scene} = source
  if (scene.environment !== 'ring' || scene.actors.length !== 2 || unitConversion(relation.unit,'h')?.cmp(1) !== 0 ||
      !op(left,'sub') || !op(left.left,'div') || !op(left.right,'div') || !sameScalar(left.left.left,left.right.left) ||
      !sameScalar(left.left.right,{param:target}) || !op(left.right.right,'add') ||
      !sameScalar(left.right.right.left,{param:target}) || !op(left.right.right.right,'div') ||
      !sameScalar(left.right.right.right.left,scene.extent)) return
  const [slowTime,fastTime] = [left.left,left.right]
  const slow = scene.actors.find(actor => actor.stages.length === 1 && sameScalar(actor.stages[0].rate,slowTime.right))
  const fast = scene.actors.find(actor => actor.stages.length === 2 && sameScalar(actor.stages[0].rate,fastTime.right))
  const course = slow && fast && raceParticipants(slow,fast)
  const laps = otherFactor(slowTime.left,scene.extent)
  if (!course || !fast || laps === undefined) return
  const finish = fast.stages[1]
  if (finish.start.kind !== 'time' || !sameScalar(finish.start.minutes,fastTime)) return
  return {...course,laps,passTime:left.right.right.right.right,gap:right,relations:[relation],stopRates:[finish.rate],
    raceRates:[slowTime.right,fastTime.right]}
}
