import { parameterDomain, sameScalar, type Actor, type Lesson, type Parameter, type Scalar } from './model'
import { q } from './rational'
import { sceneUnits, unitConversion } from './units'

type RingParameter = Pick<Parameter, 'id' | 'unit' | 'domain' | 'role'>
type RingSource<P extends RingParameter> = Pick<Lesson, 'scene' | 'relations'> & {parameters: readonly P[]}

function expression(value: Scalar, operation: 'add' | 'mul' | 'sub' | 'div'): value is Extract<Scalar, {op: string}> {
  return typeof value === 'object' && 'op' in value && value.op === operation
}

export function otherFactor(product: Scalar, factor: Scalar): Scalar | undefined {
  if (!expression(product, 'mul')) return
  if (sameScalar(product.left, factor)) return product.right
  if (sameScalar(product.right, factor)) return product.left
}

export function ringLeadBound<P extends RingParameter>(source: RingSource<P>, lead: Scalar) {
  for (const relation of source.relations ?? []) {
    if (unitConversion(relation.unit, source.scene.unit)?.cmp(1) !== 0) continue
    for (const [product, distance] of [[relation.left, relation.right], [relation.right, relation.left]]) {
      if (!sameScalar(distance, lead)) continue
      const fraction = otherFactor(product, source.scene.extent)
      if (typeof fraction !== 'object' || !('param' in fraction)) continue
      const parameter = source.parameters.find(p => p.id === fraction.param && p.unit === '1')
      if (!parameter) continue
      const bound = parameterDomain(parameter)
      if (bound?.max === undefined) continue
      const upper = q(bound.max).cmp(1)
      if (upper < 0 || upper === 0 && bound.maxExclusive) return {parameter, relation}
    }
  }
}

function overtakeCommands<P extends RingParameter>(source: RingSource<P>, early: Actor, late: Actor) {
  const {scene} = source
  const [first] = early.stages, [second] = late.stages
  if (scene.environment !== 'ring' ||
      early.stages.length !== 1 || late.stages.length !== 1 || first.graph || second.graph ||
      first.docked || second.docked || first.start.kind !== 'time' || second.start.kind !== 'time' ||
      !sameScalar(early.initial, late.initial) || !expression(first.rate, 'sub') ||
      !sameScalar(first.rate.left, second.rate) || !expression(first.rate.right, 'div') ||
      !sameScalar(first.rate.right.left, scene.extent)) return
  const advantage = first.rate.right
  return {firstStart:first.start.minutes,delay:second.start.minutes,nextPass:advantage.right,advantage,earlyRate:first.rate,lateRate:second.rate}
}

/** Recognize the stated time between consecutive passes and the first pass
 * equation. Read the source clocks and check the result in the caller. */
export function* ringOvertakeSources<P extends RingParameter>(source: RingSource<P>, early: Actor, late: Actor) {
  const {scene} = source
  const commands = overtakeCommands(source,early,late)
  if (!commands || scene.period !== 'minute') return
  for (const relation of source.relations ?? []) {
    if (unitConversion(relation.unit, scene.unit)?.cmp(1) !== 0) continue
    for (const [headStart, catchUp] of [[relation.left, relation.right], [relation.right, relation.left]]) {
      const delay = otherFactor(headStart, commands.earlyRate)
      const firstPass = otherFactor(catchUp, commands.advantage)
      if (delay === undefined || !sameScalar(delay, commands.delay) || firstPass === undefined) continue
      const lead = ringLeadBound(source, catchUp)
      if (lead) yield {firstStart: commands.firstStart, delay, firstPass, nextPass: commands.nextPass, relation, lead}
    }
  }
}

/** The compact equality is the first pass equation solved for the late speed. */
export function* compactRingOvertakeSources<P extends RingParameter>(source: RingSource<P>, early: Actor, late: Actor) {
  const commands = overtakeCommands(source,early,late)
  if (!commands) return
  const unit = sceneUnits(source.scene).rate
  for (const relation of source.relations ?? []) {
    if (unitConversion(relation.unit,unit)?.cmp(1) !== 0) continue
    for (const [speed, formula] of [[relation.left,relation.right],[relation.right,relation.left]]) {
      if (!sameScalar(speed,commands.lateRate)) continue
      const factor = otherFactor(formula,commands.advantage)
      if (factor === undefined || !expression(factor,'add')) continue
      const ratio = sameScalar(factor.left,'1') ? factor.right : sameScalar(factor.right,'1') ? factor.left : undefined
      if (ratio === undefined || !expression(ratio,'div') || !sameScalar(ratio.right,commands.delay)) continue
      yield {firstStart:commands.firstStart,delay:commands.delay,firstPass:ratio.left,nextPass:commands.nextPass,relation}
    }
  }
}
