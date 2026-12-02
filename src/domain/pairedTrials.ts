import { isAccumulation, periodTimeUnit, sameScalar, type Actor, type Lesson, type Relation, type Scalar } from './model'
import type { Rational } from './rational'
import { displayUnit, sceneUnits } from './units'

type PairScene = Pick<Lesson, 'scene' | 'question' | 'relations'>

export interface PairedTrial {
  relation: Relation
  participants: [Actor, Actor]
  given: Scalar
}

export function pairKey(a: string, b: string): string {
  return JSON.stringify([a, b].sort())
}

type Formula = Extract<Scalar, {op: string}>

function isFormula(value: Scalar, op: Formula['op']): value is Formula {
  return typeof value === 'object' && 'op' in value && value.op === op
}

/** Each individual rate is the common half-sum less the measured rate of the other two. */
export function complementaryPairRates(rates: readonly Scalar[]) {
  if (rates.length !== 3 || !rates.every(rate => isFormula(rate, 'sub'))) return
  const total = rates[0].left
  if (!rates.every(rate => sameScalar(rate.left, total)) || !isFormula(total, 'div') || !sameScalar(total.right, '2')) return
  const terms = (value: Scalar): Scalar[] => isFormula(value, 'add') ? [...terms(value.left), ...terms(value.right)] : [value]
  const totalTerms = terms(total.left)
  if (totalTerms.length !== 3 || !rates.every(rate => totalTerms.filter(term => sameScalar(term, rate.right)).length === 1)) return
  return {total, complements: rates.map(rate => rate.right)}
}

/** Match the pair sums to the three fixed stage commands of the joint run. */
export function pairedTrials({scene, question, relations}: PairScene, startsAtZero: (time: Scalar) => boolean) {
  if (question.kind !== 'stockTarget' || !isAccumulation(scene.environment) || scene.independentStocks || scene.actors.length !== 3) return
  const actors = new Map<string, Actor>()
  for (const actor of scene.actors) {
    const [stage] = actor.stages
    if (actor.stages.length !== 1 || stage.start.kind !== 'time' || !startsAtZero(stage.start.minutes) ||
      typeof stage.rate === 'string' || !('param' in stage.rate) || stage.docked || stage.graph || actor.trialId !== undefined) return
    actors.set(stage.rate.param, actor)
  }
  if (actors.size !== 3) return
  const unit = displayUnit(sceneUnits(scene).rate, 'en')
  const trials = new Map<string, PairedTrial>()
  const member = (term: Scalar) => typeof term === 'object' && 'param' in term && actors.has(term.param) ? term.param : undefined
  for (const relation of relations ?? []) {
    if (displayUnit(relation.unit, 'en') !== unit) continue
    for (const [sum, given] of [[relation.left, relation.right], [relation.right, relation.left]]) {
      if (typeof sum === 'string' || !('op' in sum) || sum.op !== 'add') continue
      const a = member(sum.left), b = member(sum.right)
      if (a && b && a !== b) trials.set(pairKey(a, b), {relation, participants: [actors.get(a)!, actors.get(b)!], given})
    }
  }
  if (trials.size === 3) return {actors, trials}
}

/** A quotient denotes a measurement only when its operands are a quantity and
 * a duration and reproduce the declared rate in the scene's period. */
export function pairedMeasurement(given: Scalar, scene: PairScene['scene'], read: (value: Scalar, unit: string) => Rational | undefined) {
  const units = sceneUnits(scene)
  const rate = read(given, units.rate)
  if (!rate || rate.cmp(0) <= 0) return
  if (typeof given !== 'object' || !('op' in given) || given.op !== 'div') return {rate}
  const timeUnit = periodTimeUnit(scene.period)
  const amount = read(given.left, units.quantity)
  const elapsed = read(given.right, timeUnit)
  if (!amount || !elapsed || amount.cmp(0) <= 0 || elapsed.cmp(0) <= 0 || amount.div(elapsed).cmp(rate) !== 0) return
  return {rate, sample: {amount, elapsed, amountSource: given.left, timeSource: given.right, timeUnit}}
}
