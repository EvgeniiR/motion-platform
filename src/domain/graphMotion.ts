import { appLocale, type AppLocale } from '../i18n/locale'
import { tr } from '../i18n/messages'
import { riverCurrent, isLinearRoute, parameterIds, type Actor, type GraphQuantity, type GraphSegment, type Lesson, type Scalar, type Stage } from './model'
import { graphStageRate } from './graphSegment'
import { q } from './rational'
import { compileScene } from './simulation'
import { provedGraphReading } from '../solver/graphReadings'
import { describeDomainError } from './errors'
import { displayUnit, resolveQuantity, sceneUnits } from './units'

export { projectGraphMotion } from './graphSegment'
export type { GraphQuantity } from './model'

export interface GraphVertex {stageId?: string; minutes: string; value: string; direction?: 1 | -1}
export interface GraphMotionSource {label: string; path: string; actorId?: string; parameterId?: string}
export interface GraphMotionSpan {
  id: string
  label: string
  editable: boolean
  lockStartValue: boolean
  lockEndValue?: boolean
  declared?: boolean
  vertices: GraphVertex[]
  sources: GraphMotionSource[]
}
const graphMotionMessages = {
  stages: {ru:'Выберите последовательные этапы одного участка.', en:'Choose consecutive stages from one section.'},
  vertices: {ru:'Нужны хотя бы две вершины на доступном участке.', en:'At least two vertices are required on an editable section.'},
  order: {ru:'Сохраните исходные этапы и их порядок.', en:'Keep the original stages in their original order.'},
  number: {ru:'Введите точное время и значение в строке {{0}}.', en:'Enter an exact time and value in row {{0}}.'},
  timeOrder: {ru:'Время каждой следующей вершины должно быть больше предыдущего.', en:'Each vertex time must be later than the previous one.'},
  timeBoundary: {ru:'Сохраните время начала и конца выбранного участка.', en:'Keep the start and end times of the selected section.'},
  initial: {ru:'Начальное значение задаёт предшествующее движение.', en:'The preceding motion determines the initial value.'},
  final: {ru:'Конечное значение задано следующей вершиной графика.', en:'The next vertex determines the final value.'},
  distance: {ru:'Накопленный путь не может убывать или быть отрицательным.', en:'Total distance travelled must be nonnegative and cannot decrease.'},
  direction: {ru:'Укажите направление этого участка, чтобы определить координату по пути.', en:'Choose the direction of travel so the distance can be used to find the position.'},
  unavailable: {ru:'Выбранный участок больше недоступен.', en:'The selected section is no longer available.'},
  scene: {ru:'Проверьте координаты вершин.', en:'Check the graph vertices.'},
} as const

type GraphMotionErrorCode = keyof typeof graphMotionMessages

function graphMotionMessage(code: GraphMotionErrorCode, locale: AppLocale, row?: number): string {
  return graphMotionMessages[code][locale].replace('{{0}}', String((row ?? 0) + 1))
}

export class GraphMotionError extends Error {
  constructor(readonly code: GraphMotionErrorCode, readonly row?: number, options?: ErrorOptions) {
    super(graphMotionMessage(code, 'en', row), options)
  }
}

export function describeGraphMotionError(error: unknown, locale: AppLocale = appLocale()): string {
  if (!(error instanceof GraphMotionError)) return graphMotionMessage('scene', locale)
  if (error.code === 'scene') return describeDomainError(error.cause, locale)
  return graphMotionMessage(error.code, locale, error.row)
}

function intervalLabel(start: string, end: string): string {
  return start + '–' + end + ' ' + displayUnit('min')
}

export function declaredGraphSegments(lesson: Lesson, actorId: string, quantity: GraphQuantity) {
  const actor = lesson.scene.actors.find(entry => entry.id === actorId)
  return actor?.stages.flatMap(stage => stage.graph?.quantity === quantity && stage.start.kind === 'time' &&
    typeof stage.start.minutes === 'string' ? [{stageId:stage.id, minutes:stage.start.minutes, graph:stage.graph}] : []) ?? []
}

function source(lesson: Lesson, actor: Actor, path: string, label: string, scalar?: Scalar): GraphMotionSource[] {
  const uses = scalar === undefined ? [] : parameterIds(scalar)
  return [{actorId:actor.id, path, label}, ...uses.map(id => ({
    parameterId:id, path:id + '.value', label:lesson.parameters.find(p => p.id === id)?.label ?? id,
  }))]
}

/** Begin with the selected actor's authored commands. Knots of other actors,
 * animation samples and inferred event timestamps are never draft vertices. */
export function graphMotionSpans(lesson: Lesson, actorId: string, quantity: GraphQuantity): GraphMotionSpan[] {
  const actor = lesson.scene.actors.find(a => a.id === actorId)
  if (!actor) return []
  const scene = lesson.scene
  const spans: GraphMotionSpan[] = []
  for (const [index, stage] of actor.stages.entries()) {
    const next = actor.stages[index + 1]
    const startText = stage.start.kind === 'time' && typeof stage.start.minutes === 'string' ? stage.start.minutes : undefined
    if (startText !== undefined && q(startText).cmp(scene.duration) >= 0) continue
    const endText = next ? next.start.kind === 'time' && typeof next.start.minutes === 'string'
      ? next.start.minutes : undefined : scene.duration
    const issues: GraphMotionSource[] = []
    function rule(s: Stage) {
      const time = 'minutes' in s.start ? s.start.minutes : undefined
      const path = s.start.kind === 'time' ? '.minutes' : '.start'
      return source(lesson, actor!, s.id + path, tr('Начало этапа {{0}}', 'Stage {{0}} start', actor!.stages.indexOf(s) + 1), time)
    }
    if (!isLinearRoute(scene.environment)) issues.push({path:'environment', label:tr('Среда сцены', 'Scene environment')})
    if (startText === undefined) issues.push(...rule(stage))
    if (next && endText === undefined) issues.push(...rule(next))
    if (stage.docked || (typeof stage.rate !== 'string' && !stage.graph))
      issues.push(...source(lesson, actor, stage.id + '.rate', stage.docked ? tr('Стоянка у берега', 'Docked at the shore') : tr('Источник скорости', 'Speed source'), stage.rate))
    if (stage.graph && stage.graph.quantity !== quantity)
      issues.push(...source(lesson, actor, stage.id + '.start', tr('Этап задан графиком {{0}}', 'Stage defined by {{0}}', quantity === 'distance' ? 'x(t)' : 's(t)')))
    let vertices: GraphVertex[] = []
    if (!issues.length && startText !== undefined && endText !== undefined) {
      const start = q(startText)
      const naturalEnd = q(endText)
      const end = !stage.graph && naturalEnd.cmp(scene.duration) > 0 ? q(scene.duration) : naturalEnd
      if (end.cmp(start) > 0 && end.cmp(scene.duration) <= 0) {
        const from = stage.graph ? q(stage.graph.from) : provedGraphReading(lesson, actor, index, start, quantity)
        const to = stage.graph ? q(stage.graph.to) : provedGraphReading(lesson, actor, index + 1, end, quantity)
        let direction = stage.graph?.direction
        if (!stage.graph && quantity === 'distance' && typeof stage.rate === 'string') {
          const current = scene.environment === 'river' ? riverCurrent(scene, actor) : undefined
          if (current === undefined || parameterIds(current).every(id => lesson.parameters.find(p => p.id === id)?.given)) {
            const sign = graphPreviewRate(lesson, actor, stage).cmp(0)
            if (sign) direction = sign
          }
        }
        // A literal-time law may add a new anchor for an earlier unknown.
        // Blank ordinates require a deliberate entry, never an illustrated default.
        vertices = [{stageId:stage.id, minutes:start.toString(), value:from?.toString() ?? '', ...(direction && {direction})},
          {minutes:end.toString(), value:to?.toString() ?? ''}]
      }
      if (!vertices.length) {
        issues.push(...source(lesson, actor, actor.id + '.initial', tr('Начальное положение', 'Initial position'), actor.initial))
        for (const prior of actor.stages.slice(0, index + 1)) {
          if (typeof prior.rate !== 'string') issues.push(...source(lesson, actor, prior.id + '.rate', tr('Источник скорости', 'Speed source'), prior.rate))
          if (prior.start.kind !== 'time') issues.push(...rule(prior))
        }
        if (scene.environment === 'river' && (actor.current !== undefined || scene.current !== undefined)) {
          const path = actor.current === undefined ? 'current' : actor.id + '.current'
          issues.push(...source(lesson, actor, path, tr('Течение', 'Current'), riverCurrent(scene, actor)))
        }
      }
    }
    const previous = spans.at(-1)
    const declared = !!stage.graph
    const lockEndValue = next?.graph?.quantity === quantity
    if (vertices.length && previous?.editable && declared === previous.declared && previous.vertices.at(-1)?.minutes === vertices[0].minutes) {
      previous.lockEndValue = lockEndValue
      previous.vertices.splice(-1, 1, ...vertices)
      previous.label = intervalLabel(previous.vertices[0].minutes, vertices[1].minutes)
    } else {
      spans.push({id:stage.id, vertices, editable:vertices.length > 0, sources:issues, declared, lockEndValue,
        lockStartValue:!!vertices[0]?.value && (quantity === 'distance' || index !== 0 || typeof actor.initial !== 'string'),
        label:vertices.length ? intervalLabel(vertices[0].minutes, vertices[1].minutes) : tr('Этап {{0}}', 'Stage {{0}}', index + 1)})
    }
  }
  return spans
}

function graphPreviewRate(lesson: Lesson, actor: Actor, stage: Stage) {
  const {scene, parameters} = lesson
  const unit = sceneUnits(scene).rate
  return resolveQuantity(stage.rate, parameters, unit)
    .add(scene.environment === 'river' ? resolveQuantity(riverCurrent(scene, actor), parameters, unit) : 0)
}

export function graphMotionSubspan(span: GraphMotionSpan, firstStageId: string, lastStageId: string): GraphMotionSpan {
  const first = span.vertices.findIndex(v => v.stageId === firstStageId)
  const last = span.vertices.findIndex(v => v.stageId === lastStageId)
  if (!span.editable || first < 0 || last < first || last >= span.vertices.length - 1)
    throw new GraphMotionError('stages')
  const boundary = span.vertices[last + 1]
  const vertices = [...span.vertices.slice(first, last + 1), {minutes:boundary.minutes, value:boundary.value}]
  return {...span, vertices, lockStartValue:first === 0 ? span.lockStartValue : !!vertices[0].value,
    lockEndValue:last + 1 === span.vertices.length - 1 ? span.lockEndValue : span.declared,
    label:intervalLabel(vertices[0].minutes, boundary.minutes)}
}

export function validateGraphMotionVertices(span: GraphMotionSpan, quantity: GraphQuantity, vertices: readonly GraphVertex[]): void {
  if (!span.editable || vertices.length < 2) throw new GraphMotionError('vertices')
  const oldIds = span.vertices.flatMap(v => v.stageId === undefined ? [] : [v.stageId])
  const ids = vertices.flatMap(v => v.stageId === undefined ? [] : [v.stageId])
  if (ids.length !== oldIds.length || ids.some((id, i) => id !== oldIds[i]) || vertices[0].stageId !== oldIds[0] || vertices.at(-1)?.stageId !== undefined)
    throw new GraphMotionError('order')
  for (const [i, vertex] of vertices.entries()) {
    let time, value
    try { time = q(vertex.minutes); value = q(vertex.value) }
    catch { throw new GraphMotionError('number', i) }
    if (i && time.cmp(vertices[i - 1].minutes) <= 0)
      throw new GraphMotionError('timeOrder', i)
    if ((i === 0 || i === vertices.length - 1) && time.cmp(i === 0 ? span.vertices[0].minutes : span.vertices.at(-1)!.minutes) !== 0)
      throw new GraphMotionError('timeBoundary', i)
    if (i === 0 && span.lockStartValue && value.cmp(span.vertices[0].value) !== 0)
      throw new GraphMotionError('initial', i)
    if (i === vertices.length - 1 && span.lockEndValue && value.cmp(span.vertices.at(-1)!.value) !== 0)
      throw new GraphMotionError('final', i)
    if (quantity === 'distance' && (value.cmp(0) < 0 || (i && value.cmp(vertices[i - 1].value) < 0)))
      throw new GraphMotionError('distance', i)
    if (quantity === 'distance' && i && value.cmp(vertices[i - 1].value) > 0 &&
        vertices[i - 1].direction !== 1 && vertices[i - 1].direction !== -1)
      throw new GraphMotionError('direction', i - 1)
  }
}

export function applyGraphMotion(lesson: Lesson, actorId: string, quantity: GraphQuantity, spanId: string, vertices: readonly GraphVertex[]): Lesson {
  const run = graphMotionSpans(lesson, actorId, quantity).find(s => s.id === spanId)
  if (!run) throw new GraphMotionError('unavailable')
  const existing = vertices.flatMap(v => v.stageId === undefined ? [] : [v.stageId])
  const span = graphMotionSubspan(run, existing[0], existing.at(-1)!)
  validateGraphMotionVertices(span, quantity, vertices)
  const actor = lesson.scene.actors.find(a => a.id === actorId)!
  const first = actor.stages.findIndex(s => s.id === span.vertices[0].stageId)
  const after = first + span.vertices.length - 1
  const stageIds = new Set(lesson.scene.actors.flatMap(a => a.stages.map(s => s.id)))
  function newId() {
    let id: string
    do { id = 'graph-' + globalThis.crypto.randomUUID() } while (stageIds.has(id))
    stageIds.add(id)
    return id
  }
  const stages: Stage[] = vertices.slice(0, -1).map((vertex, i) => {
    const next = vertices[i + 1]
    const graph: GraphSegment = {quantity, from:q(vertex.value).toString(), to:q(next.value).toString(),
      endMinutes:q(next.minutes).toString(),
      ...(quantity === 'distance' && q(next.value).cmp(vertex.value) > 0 && {direction:vertex.direction})}
    const stage: Stage = {id:vertex.stageId ?? newId(), start:{kind:'time', minutes:q(vertex.minutes).toString()}, rate:'0', graph}
    stage.rate = graphStageRate(lesson.scene, actor, stage)
    return stage
  })
  // When the user converts a final ordinary command, its original rule still
  // applies after the explicitly authored span. Preserve any existing successor.
  const next = actor.stages[after]
  const end = stages.at(-1)!.graph!.endMinutes
  if (!next || (next.start.kind === 'time' && typeof next.start.minutes === 'string' && q(next.start.minutes).cmp(end) > 0)) {
    const previous = actor.stages[after - 1]
    stages.push({id:newId(), start:{kind:'time', minutes:end}, rate:previous.rate})
  }
  const updated = {...actor, initial:quantity === 'position' && first === 0 && typeof actor.initial === 'string' && !span.lockStartValue
    ? q(vertices[0].value).toString() : actor.initial,
    stages:[...actor.stages.slice(0, first), ...stages, ...actor.stages.slice(after)]}
  const changed = {...lesson, scene:{...lesson.scene, actors:lesson.scene.actors.map(a => a === actor ? updated : a)}}
  try { compileScene(changed) } catch (error) { throw new GraphMotionError('scene', undefined, {cause:error}) }
  return changed
}
