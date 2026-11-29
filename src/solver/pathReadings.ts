import { actorProseName } from '../content/actorProseName'
import { tr } from '../i18n/messages'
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
    if (remaining.cmp(0) < 0) throw new Contradiction(tr('Путь на известных участках превышает заданное показание пути.',
      'The distance covered on the known legs exceeds the given total distance.'))
    const {rate,minutes} = unknown[0]
    const delta = rate.times(minutes.div(proof.period))
    const [[id, factor]] = delta.terms
    const symbol = problem.parameters.find(p => p.id === id)!.label
    const signed = remaining.cmp(0) === 0 ? [remaining] : [remaining,remaining.mul(-1)]
    const roots = signed.map(d => d.sub(delta.constant).div(factor))
    const unit = unitName(problem.scene.unit)
    const actor = problem.scene.actors.find(a => a.id === actorId)!
    const periodUnit = unitName(proof.period.cmp(60) === 0 ? 'h' : 'min')
    const velocity = problem.scene.environment === 'river' ? tr('Скорость относительно берега', 'The velocity relative to the shore') : tr('Скорость со знаком', 'The signed velocity')
    const leg = tr('{{0}} равна {{1}} {{2}}/{{3}}, время на этом участке — {{4}} {{3}}.',
      '{{0}} is {{1}} {{2}}/{{3}}. This leg takes {{4}} {{3}}.',
      velocity, label(rate,problem), unit, periodUnit, format(minutes.div(proof.period)))
    const otherLegs = prior.cmp(0) === 0 ? '' : tr(' На остальных участках пройдено {{0}} {{1}}.',
      ' The distance covered on the other legs is {{0}} {{1}}.',
      format(prior), unit)
    const direction = signed.length === 1 ? tr('Перемещение на этом участке равно нулю.', 'The displacement on this leg is zero.')
      : tr('В зависимости от направления перемещение равно +{{0}} или −{{0}} {{1}}.',
        'Depending on the direction of travel, the displacement is +{{0}} or −{{0}} {{1}}.',
        format(remaining), unit)
    const explanation = tr('К {{0}} мин путь участника «{{1}}» равен {{2}} {{3}}.{{4}} {{5}} {{6}} Поэтому |{{7}}| = {{8}}. Получаем {{9}} = {{10}}.',
      'At {{0}} min, {{1}} has travelled {{2}} {{3}}.{{4}} {{5}} {{6}} Thus |{{7}}| = {{8}}, giving {{9}} = {{10}}.',
      format(till), actorProseName(actor), format(q(reading.value)), unit, otherLegs, leg, direction, label(delta,problem), format(remaining), symbol, roots.map(format).join(tr(' или ', ' or ')))
    return {id, symbol, roots, explanation}
  }
}
