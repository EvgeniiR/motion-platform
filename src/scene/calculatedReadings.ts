import type { LinkedStatement } from '../content/statementNodes'
import { isLinearRoute, parameterIds, sameScalar, type Lesson } from '../domain/model'
import { q } from '../domain/rational'
import type { Simulation } from '../domain/simulation'
import { unitConversion } from '../domain/units'
import { statedQuantity, statedStageEvents } from './statedEvents'

export function statedRouteCoordinates(statement?: LinkedStatement) {
  return new Set(statement?.nodes.flatMap(node => node.kind === 'reference' &&
    node.reference.kind === 'landmark' && node.reference.field === 'coordinate' ? [node.reference.markId] : []))
}

export function calculatedRouteMarks({scene, parameters, question, eventFacts}: Lesson, statedCoordinates?: ReadonlySet<string>) {
  const calculated = new Set<string>()
  if (!isLinearRoute(scene.environment)) return calculated
  const observedStages = new Set(eventFacts?.flatMap(fact => fact.kind === 'elapsed' ? [fact.toStageId] : []))
  const eventMarks = new Set(scene.actors.flatMap(actor => actor.stages.flatMap(stage =>
    observedStages.has(stage.id) && stage.start.kind === 'reaches' ? [stage.start.markId] : [])))
  for (const mark of scene.landmarks) {
    const sources = parameterIds(mark.at).map(id => parameters.find(parameter => parameter.id === id)!)
    const answeredCoordinate = question.kind === 'parameter' && sources.some(p => p.id === question.paramId && !p.given) &&
      (eventMarks.has(mark.id) || typeof mark.at === 'object' && 'param' in mark.at)
    // Ordered lengths and their unit conversions describe the route. A
    // position computed from a rate and duration describes the trajectory.
    const fromMotion = sources.every(p => p.given) &&
      sources.some(p => p.unit && !unitConversion(p.unit, scene.unit) && !unitConversion(p.unit, '1'))
    const complementaryPath = eventMarks.has(mark.id) && typeof mark.at === 'object' && 'op' in mark.at &&
      mark.at.op === 'sub' && sameScalar(mark.at.left, scene.extent)
    const stated = mark.role || mark.appearance || statedCoordinates?.has(mark.id)
    if (answeredCoordinate || !stated && (fromMotion || complementaryPath)) calculated.add(mark.id)
  }
  return calculated
}

export function calculatedPlaybackEnd(lesson: Lesson, simulation: Simulation, inferred: Readonly<Record<string, string>>, statedCoordinates?: ReadonlySet<string>) {
  if (lesson.workComparison) return false
  const end = simulation.duration
  // An independently supplied reading or clock anchor makes this a legitimate scale.
  if (lesson.observations?.some(point => end.cmp(point.minutes) === 0) ||
    statedStageEvents(lesson, simulation).some(event => event.time.cmp(end) === 0)) return false

  const {question, scene} = lesson
  if (question.kind === 'parameter') {
    const parameter = lesson.parameters.find(p => p.id === question.paramId)
    const answer = inferred[question.paramId]
    const toMinutes = parameter && unitConversion(parameter.unit, 'min')
    if (answer && toMinutes && q(answer).mul(toMinutes).cmp(end) === 0) return true
  }

  const marks = calculatedRouteMarks(lesson, statedCoordinates)
  if (marks.size > 0) {
    const terminalStages = new Set(simulation.events.filter(event => event.time.cmp(end) === 0).map(event => event.stageId))
    if (scene.actors.some(actor => actor.stages.some(stage =>
      terminalStages.has(stage.id) && stage.start.kind === 'reaches' && marks.has(stage.start.markId)))) return true
  }

  if (question.kind === 'stockTarget' && scene.environment === 'work' && !scene.independentStocks) {
    const target = statedQuantity(lesson, question.target, scene.unit)
    if (!target || simulation.stateAt(end).stock?.cmp(target) !== 0) return false
    return !simulation.knots.some(time => time.cmp(end) < 0 && simulation.stateAt(time).stock!.cmp(target) >= 0)
  }
  return false
}
