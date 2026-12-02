import { actorArtwork, landmarkArtwork, settingArtwork } from './sceneArtwork'
import { validateExperimentInteractions } from './experimentInteractions'
import { DomainError, type DomainErrorCode } from './errors'
import { environments, glyphs, landmarkAppearances, vesselStyles, workRuns, workTimeUnits, isAccumulation, isLinearRoute, type Lesson, type Parameter, type Scalar } from './model'
import { meetingOrdinal, checkMeetingSeparation } from './meeting'
import { q } from './rational'
import { isMeasuredTrain } from './train'
import { normalizeScalar, resolveQuantity, sceneUnits } from './units'

import { validateIndependentFills } from './fillExperiments'
import { repeatRouteMotion } from './repeatRoute'
import { validateGraphSegment } from './graphSegment'
import { invalidGraphAnchor } from '../solver/graphReadings'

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

function validateBounds(value: unknown, id: string): void {
  const domain = record(value, id + '.domain')
  if (domain.integer !== undefined && domain.integer !== true) fail('shape', id + '.integer')
  const min = domain.min === undefined ? undefined : literal(domain.min, id + '.min')
  const max = domain.max === undefined ? undefined : literal(domain.max, id + '.max')
  for (const [exclusive, bound] of [['minExclusive', min], ['maxExclusive', max]] as const) {
    const flag = domain[exclusive]
    if (flag !== undefined && typeof flag !== 'boolean') fail('shape', id + '.' + exclusive)
    if (flag && bound === undefined) fail('bounds', id)
  }
  if (min && max && (min.cmp(max) > 0 || (min.cmp(max) === 0 && (domain.minExclusive || domain.maxExclusive)))) {
    fail('bounds', id)
  }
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
    const unit = text(param.unit, id + '.unit', true)
    if (param.role !== undefined) {
      oneOf(param.role, ['duration'], id + '.role')
      if (!unit.trim()) fail('unit', id + '.unit')
      normalizeScalar({param: id}, [{id, unit}], 'h')
    }
    literal(param.value, id)
    if (param.domain !== undefined) validateBounds(param.domain, id)
    if (typeof param.given !== 'boolean') fail('shape', id + '.given')
  }
  function scalar(value: unknown, path: string, unit: string) {
    inspectScalar(value, path, parameterIds)
    try {
      return resolveQuantity(value, parameters as Parameter[], unit)
    } catch (error) {
      if (error instanceof DomainError) throw new DomainError(error.code, error.context, path)
      return fail('number', path)
    }
  }

  if (lesson.relations !== undefined) {
    const relationIds = new Set<string>()
    for (const item of list(lesson.relations, 'relations')) {
      const relation = record(item, 'relation')
      const id = unique(relation.id, 'relation.id', relationIds)
      if (relation.label !== undefined) text(relation.label, id + '.label')
      const unit = text(relation.unit, id + '.unit', true)
      for (const side of ['left', 'right'] as const) {
        const expression = relation[side]
        inspectScalar(expression, id + '.' + side, parameterIds)
        // Check dimensions without substituting the illustration. Even a zero
        // denominator at the selected trial value can be meaningful in class.
        try { normalizeScalar(expression, parameters as Parameter[], unit) }
        catch (error) {
          if (error instanceof DomainError) throw new DomainError(error.code, error.context, id + '.' + side)
          throw error
        }
      }
    }
  }
  const scene = record(lesson.scene, 'scene')
  const env = oneOf(scene.environment, environments, 'environment')
  if (scene.artwork !== undefined) oneOf(scene.artwork, settingArtwork, 'scene.artwork')
  const period = oneOf(scene.period, ['hour', 'minute', 'day'] as const, 'period')
  if (period === 'day' && !isAccumulation(env)) fail('medium', 'period')
  const units = sceneUnits({period, unit: text(scene.unit, 'unit')})
  const extent = scalar(scene.extent, 'extent', units.quantity)
  if (extent.cmp(0) <= 0) fail('positive', 'extent')
  const duration = literal(scene.duration, 'duration')
  if (duration.cmp(0) <= 0) fail('positive', 'duration')
  if (scene.current !== undefined) {
    const current = scalar(scene.current, 'current', units.rate)
    if (env !== 'river' && current.cmp(0) !== 0) fail('medium', 'current')
  }
  if (scene.finiteWork !== undefined && (scene.finiteWork !== true || env !== 'work' || scene.independentStocks || lesson.workComparison !== undefined))
    fail('medium', 'finiteWork')
  if (scene.initialStock !== undefined) {
    const stock = scalar(scene.initialStock, 'initialStock', units.quantity)
    if (!isAccumulation(env)) fail('medium', 'initialStock')
    if (stock.cmp(0) < 0) fail('nonnegative', 'initialStock')
    if (stock.cmp(extent) > 0) {
      if (env === 'tank') fail('stock', 'initialStock')
      if (scene.finiteWork) fail('orderStock', 'initialStock')
    }
  }
  const marks = new Set<string>()
  const coordinates = new Map<string, ReturnType<typeof q>>()
  const bridge = new Map<'bridgeStart' | 'bridgeEnd', ReturnType<typeof q>>()
  for (const item of list(scene.landmarks, 'landmarks')) {
    const mark = record(item, 'landmark')
    const id = unique(mark.id, 'landmark.id', marks)
    text(mark.label, id + '.label')
    const at = scalar(mark.at, id + '.at', units.quantity)
    coordinates.set(id, at)
    if (mark.artwork !== undefined) oneOf(mark.artwork, landmarkArtwork, id + '.artwork')
    if (mark.appearance !== undefined) oneOf(mark.appearance, landmarkAppearances, id + '.appearance')
    if (mark.role !== undefined) {
      const role = oneOf(mark.role, ['bridgeStart', 'bridgeEnd'] as const, id + '.role')
      if (env !== 'rail') fail('medium', id + '.role')
      if (bridge.has(role)) fail('bridge', id + '.role')
      bridge.set(role, at)
    }
  }
  const bridgeStart = bridge.get('bridgeStart')
  const bridgeEnd = bridge.get('bridgeEnd')
  if (bridgeEnd && (!bridgeStart || bridgeStart.cmp(bridgeEnd) >= 0)) {
    fail('bridge', 'bridgeStart / bridgeEnd')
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
    if (actor.artwork !== undefined) oneOf(actor.artwork, actorArtwork, id + '.artwork')
    if (actor.vessel !== undefined) oneOf(actor.vessel, vesselStyles, id + '.vessel')
    if (actor.trialId !== undefined) {
      if (!isLinearRoute(env) || actor.current !== undefined) fail('medium', id + '.trialId')
      text(actor.trialId, id + '.trialId')
    }
    if (actor.current !== undefined) {
      if (env !== 'river') fail('medium', id + '.current')
      scalar(actor.current, id + '.current', units.rate)
    }
    const initial = scalar(actor.initial, id + '.initial', units.quantity)
    if (env === 'work' && scene.independentStocks && initial.cmp(0) < 0) fail('nonnegative', id + '.initial')
    if (actor.length !== undefined && scalar(actor.length, id + '.length', units.quantity).cmp(0) <= 0) fail('positive', id + '.length')
    for (const [index, item] of list(actor.stages, id + '.stages').entries()) {
      const stage = record(item, id + '.stage')
      const sid = unique(stage.id, 'stage.id', stages)
      if (stage.artwork !== undefined) oneOf(stage.artwork, actorArtwork, sid + '.artwork')
      const rate = scalar(stage.rate, sid + '.rate', units.rate)
      if (env === 'work' && (scene.independentStocks || scene.finiteWork) && rate.cmp(0) < 0) fail('nonnegative', sid + '.rate')
      if (stage.docked !== undefined && typeof stage.docked !== 'boolean') fail('shape', sid + '.docked')
      if (stage.docked && ((env !== 'lake' && env !== 'river') || rate.cmp(0) !== 0)) fail('medium', sid + '.docked')
      const trigger = record(stage.start, sid + '.start')
      switch (oneOf(trigger.kind, ['time','afterPrevious','distance','reaches'], sid + '.start')) {
        case 'afterPrevious':
        case 'time':
          if (trigger.kind === 'afterPrevious' && index === 0) fail('predecessor', sid + '.start')
          if (scalar(trigger.minutes, sid + '.minutes', units.time).cmp(0) < 0) fail('nonnegative', sid + '.minutes')
          break
        case 'distance':
          reference(trigger.actorId, sid + '.actorId', actorIds)
          if (scalar(trigger.distance, sid + '.distance', units.quantity).cmp(0) < 0) fail('nonnegative', sid + '.distance')
          break
        case 'reaches':
          reference(trigger.actorId, sid + '.actorId', actorIds)
          reference(trigger.markId, sid + '.markId', marks)
          break
      }
    }
  }
  const typedLesson = input as Lesson
  validateIndependentFills(typedLesson)
  if (scene.repeatRoute !== undefined) {
    const repeat = record(scene.repeatRoute,'repeatRoute')
    reference(repeat.stopMarkId,'repeatRoute.stopMarkId',marks)
    scalar(repeat.returnMinutes,'repeatRoute.returnMinutes',units.time)
    if (actors.length !== 1) fail('repeatRoute','repeatRoute')
    repeatRouteMotion(typedLesson)
  }
  for (const actor of typedLesson.scene.actors) {
    actor.stages.forEach((stage, index) => validateGraphSegment(typedLesson.scene, actor, stage, actor.stages[index + 1]))
  }
  const invalidAnchor = invalidGraphAnchor(typedLesson)
  if (invalidAnchor) fail('graph', invalidAnchor + '.graph')
  if (lesson.eventFacts !== undefined) {
    const ids = new Set<string>()
    for (const item of list(lesson.eventFacts, 'eventFacts')) {
      const fact = record(item, 'eventFact')
      const id = unique(fact.id, 'eventFact.id', ids)
      const kind = oneOf(fact.kind, ['elapsed', 'distanceAtStage'] as const, id + '.kind')
      if (kind === 'elapsed') {
        reference(fact.fromStageId, id + '.fromStageId', stages)
        reference(fact.toStageId, id + '.toStageId', stages)
        if (scalar(fact.minutes, id + '.minutes', units.time).cmp(0) < 0) fail('nonnegative', id + '.minutes')
      } else {
        reference(fact.stageId, id + '.stageId', stages)
        reference(fact.actorId, id + '.actorId', actorIds)
        if (scalar(fact.distance, id + '.distance', units.quantity).cmp(0) < 0) fail('nonnegative', id + '.distance')
      }
    }
  }
  if (lesson.observations !== undefined) {
    const observationIds = new Set<string>()
    for (const item of list(lesson.observations, 'observations')) {
      const observation = record(item, 'observation')
      const id = unique(observation.id, 'observation.id', observationIds)
      const quantity = record(observation.quantity, id + '.quantity')
      const kind = oneOf(quantity.kind, ['position', 'distance', 'leftEnd', 'stock'], id + '.quantity.kind')
      if (kind === 'stock') {
        if (!isAccumulation(env) || scene.independentStocks) fail('medium', id + '.stock')
      } else {
        reference(quantity.actorId, id + '.actorId', actorIds)
        if (kind === 'leftEnd' && !isMeasuredTrain(env, actors.find(actor => actor.id === quantity.actorId))) fail('trainEnd', id)
      }
      const minutes = literal(observation.minutes, id + '.minutes')
      if (minutes.cmp(0) < 0 || minutes.cmp(duration) > 0) fail('outside', id + '.minutes')
      const value = literal(observation.value, id + '.value')
      if (kind === 'distance' && value.cmp(0) < 0) fail('nonnegative', id + '.value')
    }
  }
  const question = record(lesson.question, 'question')
  switch (oneOf(question.kind, ['averageSpeed','speedProfile','graphSpeed','trainPassage','catch','stockTarget','position','firstCoincidence','custom','parameter','arrival','distance','separation'], 'question.kind')) {
    case 'averageSpeed': {
      if (!isLinearRoute(env)) fail('medium', 'question.averageSpeed')
      reference(question.actorId, 'question.actorId', actorIds)
      const from = scalar(question.fromMinutes, 'question.fromMinutes', units.time)
      if (from.cmp(0) < 0) fail('nonnegative', 'question.fromMinutes')
      if (question.toStageId !== undefined) {
        if (question.toMinutes !== undefined) fail('shape', 'question.toMinutes')
        const actor = typedLesson.scene.actors.find(a => a.id === question.actorId)
        if (!actor?.stages.some(s => s.id === question.toStageId)) fail('reference', 'question.toStageId')
      } else if (scalar(question.toMinutes, 'question.toMinutes', units.time).cmp(from) <= 0) {
        fail('interval', 'question.toMinutes')
      }
      break
    }
    case 'speedProfile':
      reference(question.actorId, 'question.actorId', actorIds)
      break
    case 'graphSpeed': {
      reference(question.actorId, 'question.actorId', actorIds)
      const actor = typedLesson.scene.actors.find(a => a.id === question.actorId)
      if (!actor?.stages.some(s => s.id === question.stageId && s.graph)) fail('reference', 'question.stageId')
      break
    }
    case 'trainPassage': {
      reference(question.actorId, 'question.actorId', actorIds)
      reference(question.entryMarkId, 'question.entryMarkId', marks)
      reference(question.exitMarkId, 'question.exitMarkId', marks)
      const train = actors.find(actor => actor.id === question.actorId)!
      if (!isMeasuredTrain(env, train)) fail('train', String(train.id))
      const entry = String(question.entryMarkId)
      const exit = String(question.exitMarkId)
      if (entry !== exit && coordinates.get(entry)!.cmp(coordinates.get(exit)!) === 0) fail('passageMarks', entry + ', ' + exit)
      break
    }
    case 'parameter':
      reference(question.paramId, 'question.paramId', parameterIds)
      break
    case 'custom':
      text(question.text, 'question.text', true)
      break
    case 'catch':
      if (question.answerQuantity !== undefined) {
        oneOf(question.answerQuantity, ['position'] as const, 'question.answerQuantity')
        if (!isLinearRoute(env)) fail('medium','question.answerQuantity')
      }
      reference(question.afterStageId, 'question.afterStageId', stages)
      reference(question.firstId, 'question.firstId', actorIds)
      reference(question.secondId, 'question.secondId', actorIds)
      break
    case 'firstCoincidence':
      meetingOrdinal(question.ordinal)
      if (question.separation !== undefined) {
        const separation = scalar(question.separation, 'question.separation', units.quantity)
        checkMeetingSeparation(env, separation, extent)
        if (isLinearRoute(env) && separation.cmp(0) > 0 && question.firstId === question.secondId)
          fail('duplicate', 'question.secondId')
      }
      reference(question.firstId, 'question.firstId', actorIds)
      reference(question.secondId, 'question.secondId', actorIds)
      if (scalar(question.afterMinutes, 'question.afterMinutes', units.time).cmp(0) < 0) fail('nonnegative', 'question.afterMinutes')
      break
    case 'arrival':
      if (question.answerQuantity !== undefined && (question.answerQuantity !== 'cycle' || !scene.repeatRoute ||
          question.markId !== typedLesson.scene.repeatRoute?.stopMarkId || (question.ordinal ?? 1) !== 1 ||
          scalar(question.afterMinutes,'question.afterMinutes',units.time).cmp(0) !== 0)) fail('shape','question.answerQuantity')
      if (!isLinearRoute(env)) fail('medium', 'question.arrival')
      reference(question.actorId, 'question.actorId', actorIds)
      reference(question.markId, 'question.markId', marks)
      meetingOrdinal(question.ordinal)
      if (scalar(question.afterMinutes, 'question.afterMinutes', units.time).cmp(0) < 0) fail('nonnegative', 'question.afterMinutes')
      break
    case 'separation':
      if (!isLinearRoute(env)) fail('medium', 'question.separation')
      reference(question.firstId, 'question.firstId', actorIds)
      reference(question.secondId, 'question.secondId', actorIds)
      if (question.firstId === question.secondId) fail('duplicate', 'question.secondId')
      if (scalar(question.minutes, 'question.minutes', units.time).cmp(0) < 0) fail('nonnegative', 'question.minutes')
      break
    case 'distance':
      if (!isLinearRoute(env)) fail('medium', 'question.distance')
      // A coordinate and a path reading take the same actor and time fields.
    case 'position':
      reference(question.actorId, 'question.actorId', actorIds)
      if (scalar(question.minutes, 'question.minutes', units.time).cmp(0) < 0) fail('nonnegative', 'question.minutes')
      break
    case 'stockTarget':
      if (question.answerUnit !== undefined) oneOf(question.answerUnit, workTimeUnits, 'question.answerUnit')
      scalar(question.target, 'question.target', units.quantity)
      if (!isAccumulation(env) || scene.independentStocks) fail('medium', 'question.stockTarget')
  }

  validateExperimentInteractions(typedLesson)
  if (lesson.workComparison !== undefined) {
    const mode = record(lesson.workComparison, 'workComparison')
    if (!isAccumulation(env) || question.kind !== 'stockTarget') fail('medium', 'workComparison')
    // A comparison describes constant positive contributions to the same target.
    // A staged process or an unscoped observation belongs to a single-clock lesson.
    if (parameters.length || lesson.relations && list(lesson.relations, 'relations').length ||
      lesson.observations && list(lesson.observations, 'observations').length || marks.size) fail('shape', 'workComparison')
    if (typeof scene.extent !== 'string' || typeof question.target !== 'string' ||
        scene.initialStock !== undefined && typeof scene.initialStock !== 'string') fail('shape', 'workComparison')
    if (actors.length !== 2) fail('shape', 'workComparison.actorIds')
    const members = list(mode.actorIds, 'workComparison.actorIds')
    if (members.length !== 2 || members[0] === members[1]) fail('shape', 'workComparison.actorIds')
    for (const member of members) reference(member, 'workComparison.actorIds', actorIds)
    for (const actor of actors) {
      if (actor.glyph !== (env === 'tank' ? 'inlet' : 'worker') ||
          list(actor.stages, 'stages').length || typeof actor.initial !== 'string' ||
          q(actor.initial).cmp(0) !== 0) fail('medium', String(actor.id))
    }
    oneOf(mode.questionRun, workRuns, 'workComparison.questionRun')
    const factIds = new Set<string>()
    for (const entry of list(mode.facts, 'workComparison.facts')) {
      const fact = record(entry, 'workComparison.fact')
      const id = unique(fact.id, 'workComparison.fact.id', factIds)
      const kind = oneOf(fact.kind, ['completion', 'difference'], id)
      if (kind === 'completion') oneOf(fact.run, workRuns, id + '.run')
      else oneOf(fact.longer, ['first', 'second'], id + '.longer')
      literal(fact.value, id + '.value')
      oneOf(fact.unit, workTimeUnits, id + '.unit')
    }
  }
}
