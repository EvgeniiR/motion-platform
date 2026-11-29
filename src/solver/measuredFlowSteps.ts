import type { Scalar } from '../domain/model'
import { minutesPerPeriod } from '../domain/model'
import { q } from '../domain/rational'
import { displayUnit, normalizeScalar, sceneUnits } from '../domain/units'
import { format, reader, type Problem, type Step } from './facts'

/** Explain measured flow rates only when the authored constant pipe commands or pair
 * equalities really are volume / time. All displayed numbers pass through the premise reader. */
export function measuredFlowSteps(problem: Problem): Step[] {
  const {scene, parameters} = problem
  if (scene.environment !== 'tank' || scene.independentStocks || scene.actors.some(a => a.stages.length !== 1)) return []
  const units = sceneUnits(scene)
  const period = minutesPerPeriod(scene.period)
  const timeUnit = period === 60 ? 'h' : 'min'
  const read = reader(problem)
  function measure(expression: Scalar) {
    if (typeof expression === 'string' || !('op' in expression) || expression.op !== 'div') return
    // A dimensioned numerator and denominator make this a physical measurement.
    if (typeof expression.left !== 'object' || !('param' in expression.left) ||
      typeof expression.right !== 'object' || !('param' in expression.right)) return
    try {
      normalizeScalar(expression.left,parameters,units.quantity)
      normalizeScalar(expression.right,parameters,timeUnit)
      const amount = read(expression.left,units.quantity).exact()
      const elapsed = read(expression.right,timeUnit).exact()
      const rate = amount.div(elapsed)
      return {rate, description:format(amount) + ' ' + displayUnit(units.quantity) + ' : ' +
        format(elapsed) + ' ' + displayUnit(timeUnit) + ' = ' + format(rate) + ' ' + displayUnit(units.rate)}
    } catch { return }
  }
  const steps: Step[] = []
  const pipeParams = new Map<string,string>()
  for (const actor of scene.actors) {
    const stage = actor.stages[0]
    if (actor.glyph !== 'inlet' || stage.start.kind !== 'time' || stage.start.minutes !== '0') return []
    const measurement = measure(stage.rate)
    if (measurement) steps.push({title:'Расход · ' + actor.name,body:measurement.description + '.'})
    if (typeof stage.rate === 'object' && 'param' in stage.rate) pipeParams.set(stage.rate.param,actor.name)
  }
  if (pipeParams.size !== 3) return steps
  const pairs = new Map<string,ReturnType<typeof q>>()
  for (const {left,right} of problem.relations ?? []) {
    if (typeof left !== 'object' || !('op' in left) || left.op !== 'add') continue
    const [a,b] = [left.left,left.right].map(term => typeof term === 'object' && 'param' in term ? term.param : '')
    if (a === b || !pipeParams.has(a) || !pipeParams.has(b)) continue
    const measurement = measure(right)
    if (!measurement) continue
    pairs.set([a,b].sort().join('/'),measurement.rate)
    steps.push({title:pipeParams.get(a) + ' и ' + pipeParams.get(b), body:measurement.description + '.'})
  }
  if (pairs.size === 3) {
    const rates = [...pairs.values()]
    const combined = rates.reduce((a,b) => a.add(b)).div(2)
    steps.push({title:'Находим расход трёх труб', body:'В трёх парах каждая труба учтена дважды. Складываем расходы пар и делим пополам. (' +
      rates.map(format).join(' + ') + ') : 2 = ' + format(combined) + ' ' + displayUnit(units.rate) + '.'})
  }
  return steps
}
