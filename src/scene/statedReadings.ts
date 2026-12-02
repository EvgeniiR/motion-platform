import { quantityReading } from '../timeline/readings'
import { tr } from '../i18n/messages'
import { isSimpleQuantitySymbol, resolveStatementAtom, resolveStatementQuantity } from '../content/statementNodes'
import { declaredGraphSegments } from '../domain/graphMotion'
import { fillExperimentCapacity } from '../domain/fillExperiments'
import { isLinearRoute, riverCurrent, type Lesson, type Observation, type Scalar, type WorkRun } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import type { Simulation } from '../domain/simulation'
import { displayUnit, sameGivenQuantity, sceneUnits, unitConversion } from '../domain/units'
import { statedQuantity, statedStageEvents } from './statedEvents'
import { isMeasuredTrain } from '../domain/train'
import type { RelativeSource } from './relativeReadings'
import type { SceneResolution } from '../solver/sceneInference'
import { calculatedPlaybackEnd, calculatedRouteMarks, calculatedRouteRates, type StatedReadingReferences } from './calculatedReadings'

export function offersReadingChoice(lesson: Lesson, proof: SceneResolution, relative?:RelativeSource, references?:StatedReadingReferences) {
  if (proof.kind === 'relative') return !!relative?.needsDisclosure || Object.keys(proof.inferred).length > 0
  return proof.kind === 'absolute' && (
    Object.keys(proof.inferred).length > 0 || !!lesson.workComparison ||
    lesson.scene.actors.some(actor => actor.stages.some(stage => stage.graph)) ||
    calculatedRouteRates(lesson, references).size > 0 || calculatedRouteMarks(lesson, references).size > 0 ||
    calculatedPlaybackEnd(lesson, proof.simulation, proof.inferred, references)
  )
}

// Keep authored expressions and observations separate from the numeric display lesson.
// Simulation events select the active command; their computed times and values are not givens.
export function statedReadings(lesson: Lesson, simulation: Simulation, run: WorkRun | undefined = lesson.workComparison?.questionRun, hasTrajectory = true, relative?:RelativeSource, references?:StatedReadingReferences) {
  const {scene} = lesson
  const units = sceneUnits(scene)
  const quantity = (value: Scalar, unit: string) => resolveStatementQuantity(lesson, value, unit).text
  const known = (value: Scalar, unit: string) => statedQuantity(lesson,value,unit)?.toString()
  const points: Observation[] = []
  const pointValues = new Map<string, string>()
  const occupiedIds = new Set(lesson.observations?.map(point => point.id))
  let sequence = 0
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
    let id: string
    do { id = 'scene-' + sequence++ } while (occupiedIds.has(id))
    const point = {id, quantity, value, minutes}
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
        add({kind:'stock'}, known(lesson.question.target, units.quantity), q(fact.value).mul(unitConversion(fact.unit, 'min')!).toString())
      }
    }
  }
  const events = statedStageEvents(lesson,simulation,hasTrajectory && !relative)
  const byStage = new Map(events.map(event => [event.stageId,event]))
  const eventLabels = new Map<string,string>()
  const calculatedMarks = calculatedRouteMarks(lesson, references)
  const calculatedRates = calculatedRouteRates(lesson, references)
  const marks = scene.landmarks.flatMap(mark => {
    if (calculatedMarks.has(mark.id)) return []
    const value = statedQuantity(lesson,mark.at,units.quantity)
    return value && isLinearRoute(scene.environment) ? [{id:mark.id,label:mark.label,value}] : []
  })
  for (const actor of scene.actors) {
    for (const [index,stage] of actor.stages.entries()) {
      const event = byStage.get(stage.id)
      if (!event) continue
      const time = event.time.toString()
      const start = stage.start
      // A pending first departure keeps the participant at its authored initial position.
      if (index === 0 && isLinearRoute(scene.environment)) add({kind:'position',actorId:actor.id},known(actor.initial,units.quantity),time)
      if (start.kind === 'reaches') {
        const mark = scene.landmarks.find(mark => mark.id === start.markId)
        const observer = scene.actors.find(actor => actor.id === start.actorId)
        if (!mark || !observer) continue
        const coordinate = marks.find(candidate => candidate.id === mark.id)?.value
        add({kind:'position',actorId:observer.id},coordinate?.toString(),time)
        const label = isMeasuredTrain(scene.environment, observer) ? tr('Правый конец поезда «{{0}}»', 'Right end of train “{{0}}”', observer.name) : observer.name
        eventLabels.set(event.id,tr('{{0}} у отметки «{{1}}»', '{{0}} at landmark “{{1}}”', label, mark.label))
      } else if (start.kind === 'distance') {
        add({kind:'distance',actorId:start.actorId},known(start.distance,units.quantity),time)
      }
    }
  }
  const eventNotes: string[] = []
  const statedDistances: Rational[] = []
  for (const fact of lesson.eventFacts ?? []) {
    if (fact.kind === 'distanceAtStage') {
      const value = statedQuantity(lesson,fact.distance,units.quantity)
      const event = byStage.get(fact.stageId)
      if (value) {
        statedDistances.push(value)
        if (event) add({kind:'distance',actorId:fact.actorId},value.toString(),event.time.toString())
      }
    }
    if (relative && fact.kind === 'elapsed') {
      const end = byStage.get(fact.toStageId)
      if (end) eventLabels.set(end.id,tr('Конец измерения · {{0}}', 'End of measurement · {{0}}', scene.actors.find(actor => actor.id === end.actorId)!.name))
    }
    const note = resolveStatementAtom(lesson,{kind:'eventFact',factId:fact.id})
    if (note.status === 'resolved') eventNotes.push(note.text)
  }
  const sourceQuantities = relative ? lesson.parameters.filter(p => p.given).map(p => p.label + ' · ' + quantity({param:p.id},p.unit)) : []
  const current = quantity(scene.current ?? '0', units.rate)
  const hasCurrent = scene.environment === 'river' && scene.actors.some(actor => known(riverCurrent(scene, actor), units.rate) !== '0')
  function trainRate(value: Scalar) {
    const negative = typeof value === 'object' && 'op' in value && value.op === 'sub' && value.left === '0'
    const magnitude = negative ? value.right : value
    if (typeof magnitude !== 'object' || !('param' in magnitude)) return
    const parameter = lesson.parameters.find(p => p.id === magnitude.param)
    if (!parameter?.given) return
    const speed = statedQuantity(lesson,magnitude,parameter.unit)
    if (!speed) return
    const direction = speed.cmp(0) * (negative ? -1 : 1)
    return [direction < 0 ? '←' : direction > 0 ? '→' : '', quantityReading(speed.abs(),displayUnit(parameter.unit))].filter(Boolean).join(' ')
  }
  const actors = scene.actors.map(actor => {
    const measuredTrain = isMeasuredTrain(scene.environment,actor)
    const length = measuredTrain && known(actor.length,units.quantity) !== undefined ? quantity(actor.length,units.quantity) : undefined
    const initial = quantity(actor.initial, units.quantity)
    const commands = actor.stages.map(stage => ({
      stage,
      start: simulation.events.find(event => event.stageId === stage.id)?.time,
      rate: stage.graph || calculatedRates.has(stage.id) ? undefined : quantity(stage.rate, units.rate),
      trainRate: measuredTrain && !stage.graph && !calculatedRates.has(stage.id) ? trainRate(stage.rate) : undefined,
    })).reverse()
    return {
      id: actor.id, length,
      at(time: Rational) {
        const repeated = scene.repeatRoute && simulation.stateAt(time).actors.find(a => a.id === actor.id)?.repeatStageId
        const active = repeated === undefined ? commands.find(command => command.start && command.start.cmp(time) <= 0)
          : commands.find(command => command.stage.id === repeated)
        const position = pointValues.get(key({kind:'position', actorId:actor.id}, time.toString())) ?? (time.cmp(0) === 0 ? initial : undefined)
        return {
          position, length, trainRate:active?.trainRate,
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
    events, points:relative?.points ?? points, marks:relative ? [] : marks, calculatedMarks, statedDistances:relative ? [] : statedDistances,
    eventNotes:sourceQuantities.length ? [...sourceQuantities, ...eventNotes] : eventNotes, sourceQuantities,
    openingClearance:relative?.openingClearance, eventLabels, current, hasCurrent,
    actor: (id: string, time: Rational) => {
      const absolute = actors.find(actor => actor.id === id)?.at(time)
      if (!relative || !absolute) return absolute
      const position = time.cmp(0) === 0 ? relative.initial.get(id) : undefined
      const rate = relative.rate(id,time)
      return {...absolute, position: position && quantityReading(position, units.quantity, String),
        commandedRate: rate ? quantityReading(rate, units.rate, String) : '? '+displayUnit(units.rate),
        rateFromGraph:false, waterRate:undefined, shoreRate:undefined}
    },
    trainLength: (id: string) => actors.find(actor => actor.id === id)?.length,
    stock: (time: Rational) => pointValues.get(key({kind:'stock'}, time.toString())),
    mark: (id: string) => {
      const mark = scene.landmarks.find(m => m.id === id)
      if (!mark) return
      if (relative) {
        const actor = scene.actors.find(actor => sameGivenQuantity(actor.initial, mark.at, lesson.parameters, units.quantity))
        const coordinate = actor && relative.initial.get(actor.id)
        if (!coordinate) return { text: '? ' + displayUnit(units.quantity), compact: undefined }
        const text = quantityReading(coordinate, units.quantity, String)
        return { text, compact: text }
      }
      const { text, status } = resolveStatementQuantity(lesson, mark.at, units.quantity)
      const paramId = typeof mark.at === 'object' && 'param' in mark.at ? mark.at.param : undefined
      const hasSymbol = lesson.parameters.some(p => p.id === paramId && isSimpleQuantitySymbol(p.label))
      return { text, compact: status === 'resolved' || hasSymbol ? text : undefined }
    },
    capacityGiven: (id: string) => {
      const actor = scene.actors.find(actor => actor.id === id)
      const capacity = actor && fillExperimentCapacity(actor)
      return capacity !== undefined && statedQuantity(lesson,capacity,units.quantity) !== undefined
    },
    extent: quantity(scene.extent, units.quantity),
    extentGiven: statedQuantity(lesson,scene.extent,units.quantity) !== undefined,
  }
}
export type StatedReadings = ReturnType<typeof statedReadings>
