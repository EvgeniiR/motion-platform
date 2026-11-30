import { tr } from '../i18n/messages'
import type { Scalar } from '../domain/model'
import { minutesPerPeriod } from '../domain/model'
import { displayQuantityUnit, displayUnit, normalizeScalar, sceneUnits } from '../domain/units'
import { divisionText, rateNumber, rateUnitInProse } from './notation'
import { format, reader, type Problem, type Step } from './facts'

interface FlowMeasurement {
  actorId: string
  calculation: string
  step: Step
}

/** Explain measured flow rates only when the authored constant pipe commands really are volume / time. All displayed numbers pass through the premise reader. */
export function measuredFlowSteps(problem: Problem): FlowMeasurement[] {
  const {scene, parameters} = problem
  const tank = scene.environment === 'tank'
  if ((!tank && scene.environment !== 'work') || scene.independentStocks || scene.actors.some(a => a.stages.length !== 1)) return []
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
      if (amount.cmp(0) <= 0 || elapsed.cmp(0) <= 0) return
      const rate = amount.div(elapsed)
      if (read(expression,units.rate).exact().cmp(rate) !== 0) return
      return {calculation:divisionText(amount,elapsed) + ' = ' + rateNumber(units.rate,rate),
        whole:!tank && displayUnit(units.quantity,'en') === 'job' && amount.cmp(1) === 0, description:format(amount) + ' ' + displayQuantityUnit(units.quantity, amount) + ' ÷ ' +
        format(elapsed) + ' ' + displayUnit(timeUnit) + ' = ' + rateNumber(units.rate,rate) + ' ' + rateUnitInProse(units.rate, rate)}
    } catch { return }
  }
  const measurements: FlowMeasurement[] = []
  for (const actor of scene.actors) {
    const stage = actor.stages[0]
    if ((tank && actor.glyph !== 'inlet') || stage.docked || stage.graph ||
        stage.start.kind !== 'time' || stage.start.minutes !== '0') return []
    const measurement = measure(stage.rate)
    if (measurement) measurements.push({actorId:actor.id,calculation:measurement.calculation,step:{
      title:tank ? tr('Расход · {{0}}', 'Flow rate · {{0}}', actor.name) : tr('Производительность · {{0}}', 'Work rate · {{0}}', actor.name),
      body:(measurements.length > 0 ? '' : measurement.whole ? tr('Примем всю работу за 1. Делим 1 на время самостоятельной работы. ', 'Count the whole job as one unit. Divide 1 by the time needed to finish it alone. ')
        : tank ? tr('Чтобы найти расход, делим объём пробы на время наполнения. ', 'Divide the measured volume by the filling time to find the flow rate. ')
          : tr('Делим выполненную работу на затраченное время. ', 'Divide the completed work by the time taken. ')) + measurement.description + '.'}})
  }
  return measurements
}
