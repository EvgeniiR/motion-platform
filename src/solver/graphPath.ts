import { q } from '../domain/rational'
import { Contradiction, format, label, number, type Linear, type Problem, unitName } from './facts'
import { participant, premises } from './intervals'
import type { RootSet } from './polynomial'

/** One unknown displacement can have either sign. Determine the two exact
 * candidates before applying the domain, other vertices and event facts. */
export function graphPathRoots(problem: Problem): RootSet | undefined {
  const anchors = problem.graphAnchors?.filter(a => a.quantity.kind === 'distance')
  if (!anchors?.length || problem.parameters.every(p => p.value)) return
  const proof = premises(problem)
  for (const anchor of anchors) {
    if (anchor.quantity.kind !== 'distance') continue
    const till = q(anchor.minutes)
    const legs = new Map<number, Linear>()
    for (const interval of proof.intervals) {
      if (interval.start.cmp(till) >= 0) break
      const end = interval.end && interval.end.cmp(till) < 0 ? interval.end : till
      const moving = participant(interval, anchor.quantity.actorId)
      const delta = moving.rate.times(end.sub(interval.start).div(proof.period))
      legs.set(moving.next, (legs.get(moving.next) ?? number(0)).plus(delta))
    }
    const unknown = [...legs.values()].filter(d => d.terms.size)
    if (unknown.length !== 1 || unknown[0].terms.size !== 1) continue
    const prior = [...legs.values()].filter(d => !d.terms.size).reduce((sum,d) => sum.add(d.constant.abs()), q(0))
    const remaining = q(anchor.value).sub(prior)
    if (remaining.cmp(0) < 0) throw new Contradiction('Уже пройденный путь превышает значение в вершине графика.')
    const delta = unknown[0]
    const [[id, factor]] = delta.terms
    const symbol = problem.parameters.find(p => p.id === id)!.label
    const signed = remaining.cmp(0) === 0 ? [remaining] : [remaining,remaining.mul(-1)]
    const roots = signed.map(d => d.sub(delta.constant).div(factor))
    const unit = unitName(problem.scene.unit)
    const explanation = 'К ' + format(till) + ' мин накопленный путь равен ' + format(q(anchor.value)) + ' ' + unit +
      '. На остальных участках пройдено ' + format(prior) + ' ' + unit + '. Поэтому |' + label(delta,problem) +
      '| = ' + format(remaining) + '. Получаем ' + symbol + ' = ' + roots.map(format).join(' или ') + '.'
    return {id, symbol, roots, explanation}
  }
}
