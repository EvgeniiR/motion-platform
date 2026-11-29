import { isAccumulation } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { Contradiction, format, label, type Linear, type Problem, unitName } from './facts'
import { participant, premises } from './intervals'
import type { RootSet } from './polynomial'

/** One unknown displacement can have either sign. Determine the two exact
 * candidates before applying the domain, other readings and event facts. A switch by another actor only splits the
 * same uniform leg into shorter intervals. */
export function pathReadingRoots(problem: Problem): RootSet | undefined {
  if (isAccumulation(problem.scene.environment)) return
  const readings = [...(problem.observations ?? []), ...(problem.graphAnchors ?? [])].filter(r => r.quantity.kind === 'distance')
  if (!readings.length || problem.parameters.every(p => p.value !== undefined)) return
  const proof = premises(problem)
  for (const reading of readings) {
    if (reading.quantity.kind !== 'distance') continue
    const {actorId} = reading.quantity
    const till = q(reading.minutes)
    const legs = new Map<number, {rate:Linear; minutes:Rational}>()
    for (const interval of proof.intervals) {
      if (interval.start.cmp(till) >= 0) break
      const end = interval.end && interval.end.cmp(till) < 0 ? interval.end : till
      const moving = participant(interval, actorId)
      const minutes = (legs.get(moving.next)?.minutes ?? q(0)).add(end.sub(interval.start))
      legs.set(moving.next, {rate:moving.rate, minutes})
    }
    const unknown = [...legs.values()].filter(leg => leg.rate.terms.size)
    if (unknown.length !== 1 || unknown[0].rate.terms.size !== 1) continue
    const knownLegs = [...legs.values()].filter(leg => !leg.rate.terms.size)
    const prior = knownLegs.reduce((sum,leg) => sum.add(leg.rate.constant.abs().mul(leg.minutes).div(proof.period)), q(0))
    const remaining = q(reading.value).sub(prior)
    if (remaining.cmp(0) < 0) throw new Contradiction('Путь на известных участках превышает заданное показание пути.')
    const {rate,minutes} = unknown[0]
    const delta = rate.times(minutes.div(proof.period))
    const [[id, factor]] = delta.terms
    const symbol = problem.parameters.find(p => p.id === id)!.label
    const signed = remaining.cmp(0) === 0 ? [remaining] : [remaining,remaining.mul(-1)]
    const roots = signed.map(d => d.sub(delta.constant).div(factor))
    const unit = unitName(problem.scene.unit)
    const actor = problem.scene.actors.find(a => a.id === actorId)!
    const periodUnit = proof.period.cmp(60) === 0 ? 'ч' : 'мин'
    const velocity = problem.scene.environment === 'river' ? 'Скорость относительно берега' : 'Скорость со знаком'
    const leg = velocity + ' равна ' + label(rate,problem) + ' ' + unit + '/' + periodUnit
      + ', время на этом участке — ' + format(minutes.div(proof.period)) + ' ' + periodUnit + '.'
    const otherLegs = prior.cmp(0) === 0 ? '' : ' На остальных участках пройдено ' + format(prior) + ' ' + unit + '.'
    const direction = signed.length === 1 ? 'Перемещение на этом участке равно нулю.'
      : 'В зависимости от направления перемещение равно +' + format(remaining) + ' или −' + format(remaining) + ' ' + unit + '.'
    const explanation = 'К ' + format(till) + ' мин путь участника «' + actor.name + '» равен '
      + format(q(reading.value)) + ' ' + unit + '.' + otherLegs + ' ' + leg + ' ' + direction + ' Поэтому |' + label(delta,problem)
      + '| = ' + format(remaining) + '. Получаем ' + symbol + ' = ' + roots.map(format).join(' или ') + '.'
    return {id, symbol, roots, explanation}
  }
}
