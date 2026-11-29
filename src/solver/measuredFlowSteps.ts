import { tr } from '../i18n/messages'
import type { Scalar } from '../domain/model'
import { minutesPerPeriod } from '../domain/model'
import { displayQuantityUnit, displayUnit, normalizeScalar, sceneUnits } from '../domain/units'
import { format, reader, type Problem, type Step } from './facts'

/** Explain measured flow rates only when the authored constant pipe commands really are volume / time. All displayed numbers pass through the premise reader. */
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
      return {rate, description:format(amount) + ' ' + displayQuantityUnit(units.quantity, amount) + ' : ' +
        format(elapsed) + ' ' + displayUnit(timeUnit) + ' = ' + format(rate) + ' ' + displayQuantityUnit(units.rate, rate)}
    } catch { return }
  }
  const steps: Step[] = []
  for (const actor of scene.actors) {
    const stage = actor.stages[0]
    if (actor.glyph !== 'inlet' || stage.start.kind !== 'time' || stage.start.minutes !== '0') return []
    const measurement = measure(stage.rate)
    if (measurement) steps.push({title:tr('Расход · {{0}}', 'Flow rate · {{0}}', actor.name),body:measurement.description + '.'})
  }
  return steps
}
