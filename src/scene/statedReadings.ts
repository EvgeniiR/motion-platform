import { resolveStatementQuantity } from '../content/statementNodes'
import { declaredGraphSegments } from '../domain/graphMotion'
import { riverCurrent, parameterIds, type Lesson, type Observation, type Scalar, type WorkRun } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import type { Simulation } from '../domain/simulation'
import { resolveQuantity, sceneUnits } from '../domain/units'
import type { SceneResolution } from '../solver/sceneInference'

export function offersReadingChoice(lesson: Lesson, proof: SceneResolution) {
  return proof.kind === 'absolute' && (
    Object.keys(proof.inferred).length > 0 || !!lesson.workComparison ||
    lesson.scene.actors.some(actor => actor.stages.some(stage => stage.graph))
  )
}

// Keep authored expressions and observations separate from the numeric display lesson.
// Simulation events select the active command; their computed times and values are not givens.
export function statedReadings(lesson: Lesson, simulation: Simulation, run: WorkRun | undefined = lesson.workComparison?.questionRun) {
  const {scene, parameters} = lesson
  const units = sceneUnits(scene)
  const stated = (value: Scalar) => parameterIds(value).every(id => parameters.some(p => p.id === id && p.given))
  const quantity = (value: Scalar, unit: string) => resolveStatementQuantity(lesson, value, unit).text
  const known = (value: Scalar, unit: string) => stated(value) ? resolveQuantity(value, parameters, unit).toString() : undefined
  const points: Observation[] = []
  const pointValues = new Map<string, string>()
  function key(quantity: Observation['quantity'], minutes: string) {
    return JSON.stringify([quantity.kind, 'actorId' in quantity ? quantity.actorId : null, minutes])
  }
  function remember(point: Omit<Observation,'id'>) {
    pointValues.set(key(point.quantity, q(point.minutes).toString()), quantity(point.value, units.quantity))
  }
  for (const point of lesson.observations ?? []) remember(point)
  for (const actor of scene.actors) {
    for (const metric of ['position','distance'] as const) {
      for (const {minutes,graph} of declaredGraphSegments(lesson,actor.id,metric)) {
        const quantity = {kind:metric, actorId:actor.id}
        remember({quantity, minutes, value:graph.from})
        remember({quantity, minutes:graph.endMinutes, value:graph.to})
      }
    }
  }
  function add(quantity: Observation['quantity'], value: string | undefined, minutes = '0') {
    if (value === undefined || pointValues.has(key(quantity, minutes))) return
    const point = {id: 'scene-' + points.length, quantity, value, minutes}
    remember(point)
    points.push(point)
  }
  for (const actor of scene.actors) {
    if (!run) add({kind:'position', actorId:actor.id}, known(actor.initial, units.quantity))
  }
  if (!scene.independentStocks && (scene.initialStock !== undefined || run)) add({kind:'stock'}, known(scene.initialStock ?? '0', units.quantity))
  if (run && lesson.question.kind === 'stockTarget') {
    for (const fact of lesson.workComparison!.facts) {
      if (fact.kind === 'completion' && fact.run === run) {
        add({kind:'stock'}, known(lesson.question.target, units.quantity), q(fact.value).mul(fact.unit === 'h' ? 60 : 1).toString())
      }
    }
  }
  const events = simulation.events.filter(event => {
    const stage = scene.actors.find(actor => actor.id === event.actorId)?.stages.find(stage => stage.id === event.stageId)
    return stage?.start.kind === 'time' && stated(stage.start.minutes) && (!scene.repeatRoute || event.time.cmp(0) === 0)
  })
  const current = quantity(scene.current ?? '0', units.rate)
  const hasCurrent = scene.environment === 'river' && scene.actors.some(actor => known(riverCurrent(scene, actor), units.rate) !== '0')
  const actors = scene.actors.map(actor => {
    const initial = quantity(actor.initial, units.quantity)
    const commands = actor.stages.map(stage => ({
      stage,
      start: simulation.events.find(event => event.stageId === stage.id)?.time,
      rate: stage.graph ? undefined : quantity(stage.rate, units.rate),
    })).reverse()
    return {
      id: actor.id,
      at(time: Rational) {
        const repeated = scene.repeatRoute && simulation.stateAt(time).actors.find(a => a.id === actor.id)?.repeatStageId
        const active = repeated === undefined ? commands.find(command => command.start && command.start.cmp(time) <= 0)
          : commands.find(command => command.stage.id === repeated)
        const position = pointValues.get(key({kind:'position', actorId:actor.id}, time.toString())) ?? (time.cmp(0) === 0 ? initial : undefined)
        return {
          position,
          current: quantity(riverCurrent(scene, actor), units.rate),
          commandedRate: repeated === null ? quantity('0',units.rate) : active?.rate,
          rateFromGraph: !!active?.stage.graph,
          waterRate: active?.stage.docked ? undefined : active?.rate,
          shoreRate: repeated === null || active?.stage.docked ? quantity('0', units.rate) : scene.environment === 'river' && known(riverCurrent(scene, actor), units.rate) !== '0' ? undefined : active?.rate,
        }
      },
    }
  })
  return {
    events, points, current, hasCurrent,
    actor: (id: string, time: Rational) => actors.find(actor => actor.id === id)?.at(time),
    stock: (time: Rational) => pointValues.get(key({kind:'stock'}, time.toString())),
    mark: (id: string) => {
      const mark = scene.landmarks.find(m => m.id === id)
      return mark && quantity(mark.at, units.quantity)
    },
    extent: quantity(scene.extent, units.quantity),
  }
}
export type StatedReadings = ReturnType<typeof statedReadings>
