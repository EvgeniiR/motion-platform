import { DomainError, type DomainErrorCode } from './errors'
import { environments, glyphs, isAccumulation, resolveScalar, type Lesson, type Parameter, type Scalar } from './model'
import { q } from './rational'

export { DomainError, describeDomainError } from './errors'

function fail(code: DomainErrorCode, detail: string): never {
  throw new DomainError(code, detail)
}

function record(value: unknown, path: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('shape', path)
  return value as Record<string, unknown>
}

function text(value: unknown, path: string, empty = false): string {
  if (typeof value !== 'string' || (!empty && !value.trim())) fail('shape', path)
  return value
}

function list(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) fail('shape', path)
  return value
}

function unique(value: unknown, path: string, ids: Set<string>): string {
  const id = text(value, path)
  if (ids.has(id)) fail('duplicate', path + ' · ' + id)
  ids.add(id)
  return id
}

function reference(value: unknown, path: string, ids: Set<string>): void {
  if (typeof value !== 'string' || !ids.has(value)) fail('reference', path + ' · ' + String(value))
}

function oneOf<T extends string>(value: unknown, values: readonly T[], path: string): T {
  if (!values.some(option => option === value)) fail('shape', path)
  return value as T
}

function literal(value: unknown, path: string) {
  const raw = text(value, path)
  try { return q(raw) } catch { return fail('number', path) }
}

function inspectScalar(value: unknown, path: string, ids: Set<string>, depth = 0): asserts value is Scalar {
  if (depth > 64) fail('shape', path)
  if (typeof value === 'string') {
    literal(value, path)
    return
  }
  const expr = record(value, path)
  if ('param' in expr) {
    if ('op' in expr) fail('shape', path)
    reference(expr.param, path, ids)
    return
  }
  oneOf(expr.op, ['add','sub','mul','div'], path)
  inspectScalar(expr.left, path, ids, depth + 1)
  inspectScalar(expr.right, path, ids, depth + 1)
}

/** Validate an authored lesson, including references and illustrative scalar values.
 * Dynamic stage ordering and reachability are checked by compileScene.
 */
export function validateLesson(input: unknown): asserts input is Lesson {
  const lesson = record(input, 'lesson')
  text(lesson.id, 'lesson.id')
  text(lesson.title, 'lesson.title')
  const parameters = list(lesson.parameters, 'parameters')
  const parameterIds = new Set<string>()
  for (const p of parameters) {
    const param = record(p, 'parameter')
    const id = unique(param.id, 'parameter.id', parameterIds)
    text(param.label, id + '.label')
    text(param.unit, id + '.unit', true)
    literal(param.value, id)
    if (typeof param.given !== 'boolean') fail('shape', id + '.given')
  }
  function scalar(value: unknown, path: string) {
    inspectScalar(value, path, parameterIds)
    try { return resolveScalar(value, parameters as Parameter[]) } catch { return fail('number', path) }
  }

  const scene = record(lesson.scene, 'scene')
  const env = oneOf(scene.environment, environments, 'environment')
  oneOf(scene.period, ['hour', 'minute'], 'period')
  text(scene.unit, 'unit')
  const extent = scalar(scene.extent, 'extent')
  if (extent.cmp(0) <= 0) fail('positive', 'extent')
  if (literal(scene.duration, 'duration').cmp(0) <= 0) fail('positive', 'duration')
  if (scene.current !== undefined) {
    const current = scalar(scene.current, 'current')
    if (env !== 'river' && current.cmp(0) !== 0) fail('medium', 'current')
  }
  if (scene.initialStock !== undefined) {
    const stock = scalar(scene.initialStock, 'initialStock')
    if (!isAccumulation(env)) fail('medium', 'initialStock')
    if (stock.cmp(0) < 0) fail('nonnegative', 'initialStock')
    if (env === 'tank' && stock.cmp(extent) > 0) fail('stock', 'initialStock')
  }
  const marks = new Set<string>()
  for (const item of list(scene.landmarks, 'landmarks')) {
    const mark = record(item, 'landmark')
    const id = unique(mark.id, 'landmark.id', marks)
    text(mark.label, id + '.label')
    scalar(mark.at, id + '.at')
  }
  const actors = list(scene.actors, 'actors').map(item => record(item, 'actor'))
  const actorIds = new Set<string>()
  const stages = new Set<string>()
  for (const actor of actors) unique(actor.id, 'actor.id', actorIds)
  for (const actor of actors) {
    const id = String(actor.id)
    text(actor.name, id + '.name')
    text(actor.color, id + '.color')
    oneOf(actor.glyph, glyphs, id + '.glyph')
    scalar(actor.initial, id + '.initial')
    if (actor.length !== undefined && scalar(actor.length, id + '.length').cmp(0) <= 0) fail('positive', id + '.length')
    for (const item of list(actor.stages, id + '.stages')) {
      const stage = record(item, id + '.stage')
      const sid = unique(stage.id, 'stage.id', stages)
      const rate = scalar(stage.rate, sid + '.rate')
      if (stage.docked !== undefined && typeof stage.docked !== 'boolean') fail('shape', sid + '.docked')
      if (stage.docked && ((env !== 'lake' && env !== 'river') || rate.cmp(0) !== 0)) fail('medium', sid + '.docked')
      const trigger = record(stage.start, sid + '.start')
      switch (oneOf(trigger.kind, ['time','distance','reaches'], sid + '.start')) {
        case 'time':
          if (scalar(trigger.minutes, sid + '.minutes').cmp(0) < 0) fail('nonnegative', sid + '.minutes')
          break
        case 'distance':
          reference(trigger.actorId, sid + '.actorId', actorIds)
          if (scalar(trigger.distance, sid + '.distance').cmp(0) < 0) fail('nonnegative', sid + '.distance')
          break
        case 'reaches':
          reference(trigger.actorId, sid + '.actorId', actorIds)
          reference(trigger.markId, sid + '.markId', marks)
          break
      }
    }
  }
  const question = record(lesson.question, 'question')
  switch (oneOf(question.kind, ['catch','stockTarget','position','firstCoincidence'], 'question.kind')) {
    case 'catch':
      reference(question.afterStageId, 'question.afterStageId', stages)
      reference(question.firstId, 'question.firstId', actorIds)
      reference(question.secondId, 'question.secondId', actorIds)
      break
    case 'firstCoincidence':
      reference(question.firstId, 'question.firstId', actorIds)
      reference(question.secondId, 'question.secondId', actorIds)
      if (scalar(question.afterMinutes, 'question.afterMinutes').cmp(0) < 0) fail('nonnegative', 'question.afterMinutes')
      break
    case 'position':
      reference(question.actorId, 'question.actorId', actorIds)
      if (scalar(question.minutes, 'question.minutes').cmp(0) < 0) fail('nonnegative', 'question.minutes')
      break
    case 'stockTarget':
      scalar(question.target, 'question.target')
      if (!isAccumulation(env)) fail('medium', 'question.stockTarget')
  }
}
