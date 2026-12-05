import { soloOrderRelationText } from './soloOrderStory'
import { statementWording, usesCurrentStatementWording, usesPreviousStatementWording } from './statementWording'
import { appLocale, tr } from '../i18n/messages'
import { landmarkPhrase, statementSubjectName, type LandmarkPhrase } from './statementNames'
import { eventActorName, eventStages } from './eventStage'
import { comparisonFactText, comparisonSetupText } from './workComparisonText'
import { extentName, initialStockName, rateName } from './sceneVocabulary'
import { conventionalClockStart } from '../domain/clock'
import { isAccumulation, minutesPerPeriod, parameterDomain, parameterIds, type Actor, type GraphSegment, type Lesson, type Parameter, type Scalar, type Stage, type Trigger } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { sameGivenQuantity, displayQuantityUnit, displayUnit, normalizeScalar, resolveQuantity, sceneUnits, unitConversion } from '../domain/units'
import { velocitySceneUnits } from '../domain/velocityScene'
import { formatWorkTime } from '../domain/workRate'

export type StatementReference =
  | { kind: 'parameter'; paramId: string; field: 'value'; absolute?: true }
  | { kind: 'parameter'; paramId: string; field: 'label' | 'unit' | 'integer' }
  | { kind: 'actor'; actorId: string }
  | { kind: 'landmark'; markId: string; field: 'name' | 'coordinate' }
  | { kind: 'stage'; actorId: string; stageId: string; field: 'rate'; absolute?: true }
  | { kind: 'stage'; actorId: string; stageId: string; field: 'start' }
  | { kind: 'stage'; actorId: string; stageId: string; field: 'graph'; untilStageId?: string }
  | { kind: 'scene'; field: 'extent' | 'initialStock' }
  | { kind: 'scene'; field: 'current'; absolute?: true }
  | { kind: 'clockStart' }
  | { kind: 'eventFact'; factId: string }
  | { kind: 'workComparisonSetup' }
  | { kind: 'workComparisonFact'; factId: string }
  | { kind: 'relation'; relationId: string }
  | { kind: 'question' }

export type StatementAtom = Exclude<StatementReference, { kind: 'question' }>

// A grammatical form is display-only. The source identity stays identical to a
// manually inserted reference. Documents with a form require a newer reader.
export type StatementForm = 'subject' | 'indefinite' | 'genitive' | 'dative' | 'opening' | 'place' | LandmarkPhrase

export type StatementNode =
  | { id: string; kind: 'text'; text: string }
  | { id: string; kind: 'reference'; reference: StatementReference; form?: StatementForm }

export interface LinkedStatement {
  version: 1
  nodes: StatementNode[]
}

export type ReferenceStatus = 'resolved' | 'unknown' | 'missing'

export interface ResolvedReference {
  text: string
  status: ReferenceStatus
}

export interface StatementReferenceOption {
  key: string
  group: string
  label: string
  reference: StatementReference
}

function newNodeId(): string {
  const parts = globalThis.crypto.getRandomValues(new Uint32Array(4))
  return 'statement-' + parts.join('-')
}

export function statementTextNode(text: string): Extract<StatementNode, { kind: 'text' }> {
  return { id: newNodeId(), kind: 'text', text }
}

export function statementReferenceNode(reference: StatementReference): Extract<StatementNode, { kind: 'reference' }> {
  return { id: newNodeId(), kind: 'reference', reference }
}

function formatError(): never {
  throw new Error('Invalid linked statement')
}

function record(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return formatError()
  const prototype: unknown = Object.getPrototypeOf(value)
  if (prototype !== Object.prototype && prototype !== null) return formatError()
  return value as Record<string, unknown>
}

function exactKeys(value: Record<string, unknown>, keys: readonly string[]): void {
  if (Object.keys(value).length !== keys.length || keys.some((key) => !Object.hasOwn(value, key))) formatError()
}

function readId(value: unknown): string {
  return typeof value === 'string' && value.trim() ? value : formatError()
}

function readReference(input: unknown): StatementReference {
  const ref = record(input)
  const kind = ref.kind
  switch (kind) {
    case 'parameter': {
      const { field, absolute } = ref
      const paramId = readId(ref.paramId)
      if (field === 'value' && absolute === true) {
        exactKeys(ref, ['kind', 'paramId', 'field', 'absolute'])
        return { kind, paramId, field, absolute }
      }
      exactKeys(ref, ['kind', 'paramId', 'field'])
      if (field !== 'value' && field !== 'label' && field !== 'unit' && field !== 'integer') return formatError()
      return { kind, paramId, field }
    }
    case 'actor':
      exactKeys(ref, ['kind', 'actorId'])
      return { kind, actorId: readId(ref.actorId) }
    case 'landmark': {
      exactKeys(ref, ['kind', 'markId', 'field'])
      const { field } = ref
      if (field !== 'name' && field !== 'coordinate') return formatError()
      return { kind, markId: readId(ref.markId), field }
    }
    case 'stage': {
      const { field, absolute } = ref
      const stage = { actorId: readId(ref.actorId), stageId: readId(ref.stageId) }
      if (field === 'graph' && 'untilStageId' in ref) {
        exactKeys(ref, ['kind', 'actorId', 'stageId', 'field', 'untilStageId'])
        return {kind, ...stage, field, untilStageId:readId(ref.untilStageId)}
      }
      if (field === 'rate' && absolute === true) {
        exactKeys(ref, ['kind', 'actorId', 'stageId', 'field', 'absolute'])
        return { kind, ...stage, field, absolute }
      }
      exactKeys(ref, ['kind', 'actorId', 'stageId', 'field'])
      if (field !== 'rate' && field !== 'start' && field !== 'graph') return formatError()
      return { kind, ...stage, field }
    }
    case 'scene': {
      const { field, absolute } = ref
      if (field === 'current' && absolute === true) {
        exactKeys(ref, ['kind', 'field', 'absolute'])
        return { kind, field, absolute }
      }
      exactKeys(ref, ['kind', 'field'])
      if (field !== 'extent' && field !== 'current' && field !== 'initialStock') return formatError()
      return { kind, field }
    }
    case 'clockStart':
      exactKeys(ref, ['kind'])
      return { kind }
    case 'workComparisonSetup':
      exactKeys(ref, ['kind'])
      return {kind}
    case 'eventFact':
    case 'workComparisonFact':
      exactKeys(ref, ['kind', 'factId'])
      return {kind, factId: readId(ref.factId)}
    case 'relation':
      exactKeys(ref, ['kind', 'relationId'])
      return { kind, relationId: readId(ref.relationId) }
    case 'question':
      exactKeys(ref, ['kind'])
      return { kind }
    default:
      return formatError()
  }
}

export function decodeLinkedStatement(input: unknown): LinkedStatement {
  const value = record(input)
  exactKeys(value, ['version', 'nodes'])
  if (value.version !== 1 || !Array.isArray(value.nodes)) return formatError()
  // Binding identities belong to the document. Missing source IDs remain editable.
  const seen = new Set<string>()
  const nodes = Array.from(value.nodes, (input): StatementNode => {
    const node = record(input)
    const id = readId(node.id)
    if (seen.has(id)) return formatError()
    seen.add(id)
    if (node.kind === 'text' && typeof node.text === 'string') {
      exactKeys(node, ['id', 'kind', 'text'])
      return { id, kind: 'text', text: node.text }
    }
    if (node.kind === 'reference') {
      exactKeys(node, node.form === undefined ? ['id', 'kind', 'reference'] : ['id', 'kind', 'reference', 'form'])
      const reference = readReference(node.reference)
      const form = node.form
      if (form === undefined) return {id, kind:'reference', reference}
      if (reference.kind === 'actor' && (form === 'subject' || form === 'indefinite' || form === 'genitive' || form === 'dative' || form === 'opening') ||
        reference.kind === 'stage' && reference.field === 'start' && form === 'opening' ||
        reference.kind === 'landmark' && reference.field === 'name' && (form === 'place' || form === 'fromPlace' || form === 'towardsPlace' || form === 'atPlace' || form === 'placeTitle' || form === 'ofPlace'))
        return {id, kind:'reference', reference, form}
      return formatError()
    }
    return formatError()
  })
  return { version: 1, nodes }
}

const operations = { add: '+', sub: '−', mul: '·', div: '/' } as const

/** Keep durations and linear speeds exact in the stated units, including after edits. */
function measuredDecimal(value: Rational, unit: string): string | undefined {
  if (!usesCurrentStatementWording() || value.denominator === 1n) return
  try {
    if (!unitConversion(unit, 's') && !unitConversion(unit, 'm/s')) return
  } catch {
    // Unrecognized authored spellings still render in their original units.
    return
  }
  let scale = 1n
  for (let places = 1; places <= 6; places++) {
    scale *= 10n
    if (scale % value.denominator !== 0n) continue
    const digits = (value.abs().numerator * scale / value.denominator).toString().padStart(places + 1, '0')
    const sign = value.numerator < 0n ? '−' : ''
    return sign + digits.slice(0, -places) + tr(',', '.') + digits.slice(-places)
  }
}

function withUnit(value: Rational | string, unit: string): string {
  const text = typeof value === 'string' ? value : measuredDecimal(value, unit) ?? renderNumber(value)
  if (unit === '1') return text
  const label = displayQuantityUnit(unit, typeof value === 'string' ? undefined : value)
  return label === '°' || label === '%' || !label ? text + label : text + ' ' + label
}

function renderNumber(value: Rational): string {
  return value.toString().replace('-', '−')
}

function symbol(label: string): string {
  return /\s/u.test(label) ? tr('«{{0}}»', '“{{0}}”', label) : label
}

export function isSimpleQuantitySymbol(label: string): boolean {
  return /^\p{L}[₀-₉0-9]*$/u.test(label.trim())
}

function coordinateLabel(label: string): string {
  return label.replace(/[«»“”„"]/gu, '').trim().replace(/\s+/gu, ' ').toLocaleLowerCase('ru')
}

function resolved(text: string): ResolvedReference {
  return { text, status: 'resolved' }
}

function missing(): ResolvedReference {
  return { text: tr('[ссылка недоступна]', '[missing reference]'), status: 'missing' }
}

function expression(term: Scalar, parameter: (id: string) => Parameter | undefined, nested = false): string {
  if (typeof term === 'string') return renderNumber(q(term))
  if ('param' in term) {
    const entry = parameter(term.param)!
    return entry.given ? renderNumber(q(entry.value)) : symbol(entry.label)
  }
  const text = expression(term.left, parameter, true) + ' ' + operations[term.op] + ' ' + expression(term.right, parameter, true)
  return nested ? '(' + text + ')' : text
}

// Negative stage rates are authored as a subtraction from zero. Keep the
// parameter identity and authored unit while presenting the directed quantity.
function directedTerm(value: Scalar): {operand: Scalar; negative: boolean} {
  let negative = false
  while (typeof value === 'object' && 'op' in value && value.op === 'sub' &&
      typeof value.left === 'string' && q(value.left).cmp(0) === 0) {
    negative = !negative
    value = value.right
  }
  return {operand:value, negative}
}

/** A descriptive name can identify a quantity without supplying a magnitude or an algebraic symbol. */
export function isUndisclosedDescription(lesson: Lesson, value: Scalar): boolean {
  const {operand} = directedTerm(value)
  if (typeof operand === 'string' || !('param' in operand)) return false
  const entry = lesson.parameters.find(p => p.id === operand.param)
  return entry !== undefined && !entry.given && /\s/u.test(entry.label.trim())
}

function boundSign(entry: Parameter, strict: boolean): -1 | 0 | 1 | undefined {
  const domain = parameterDomain(entry)
  const lower = domain?.min === undefined ? undefined : q(domain.min).cmp(0)
  const upper = domain?.max === undefined ? undefined : q(domain.max).cmp(0)
  if (lower === 0 && upper === 0) return 0
  if (lower === 1 || (lower === 0 && (!strict || domain?.minExclusive))) return 1
  if (upper === -1 || (upper === 0 && (!strict || domain?.maxExclusive))) return -1
}

/** A direction requires a strict sign. A nonnegative bound also allows still water. */
export function statementDirection(lesson: Lesson, value: Scalar, unit: string): -1 | 0 | 1 | undefined {
  if (parameterIds(value).every(id => lesson.parameters.some(p => p.id === id && p.given)))
    return resolveQuantity(value, lesson.parameters, unit).cmp(0)
  const {operand, negative} = directedTerm(value)
  if (typeof operand === 'string' || !('param' in operand)) return
  const entry = lesson.parameters.find(p => p.id === operand.param)
  const sign = entry && boundSign(entry, true)
  return negative && sign ? (sign === 1 ? -1 : 1) : sign
}

/** Format a statement quantity from given values and symbolic labels alone. */
export function resolveStatementQuantity(
  lesson: Lesson,
  value: Scalar,
  unit: string,
  absolute = false,
): ResolvedReference {
  const parameters = lesson.parameters
  const parameter = (id: string) => parameters.find((entry) => entry.id === id)
  const dependencies = parameterIds(value).map(parameter)
  if (dependencies.some((entry) => !entry)) return missing()

  function magnitude(value: Rational): Rational {
    return absolute ? value.abs() : value
  }

  function measuredValue(value: Rational, unit: string): ResolvedReference {
    if (lesson.scene.period === 'day' && displayUnit(unit, 'en') === 'd')
      return resolved(formatWorkTime(value, 'd', measuredDecimal(value, unit) ?? renderNumber(value)))
    return resolved(withUnit(value, unit))
  }

  if (typeof value === 'object' && 'param' in value) {
    const entry = parameter(value.param)!
    if (entry.given) return measuredValue(magnitude(q(entry.value)), entry.unit || unit)
  }

  if (dependencies.every((entry) => entry?.given)) {
    const quantity = magnitude(resolveQuantity(value, parameters, unit))
    // Literal scene times are stored in minutes. Named parameters above keep
    // the units stated by the teacher, including measurements given in hours.
    if (lesson.scene.period === 'day' && (unit === 'min' || unit === 'мин'))
      return measuredValue(quantity.div(minutesPerPeriod(lesson.scene.period)), 'd')
    return measuredValue(quantity, unit)
  }

  const {operand, negative} = directedTerm(value)
  if (typeof operand === 'object' && 'param' in operand) {
    const entry = parameter(operand.param)!
    const label = symbol(entry.label)
    const sign = boundSign(entry, false)
    let valueText = negative ? '−' + label : label
    if (absolute) valueText = sign === undefined ? '|' + label + '|' : sign === -1 ? '−' + label : label
    return {text:withUnit(valueText, entry.unit || unit), status:'unknown'}
  }
  const symbolic = expression(normalizeScalar(operand, parameters, unit), parameter)
  const formatted = absolute ? '|' + symbolic + '|' : (negative ? '−' : '') + '(' + symbolic + ')'
  return { text: withUnit(formatted, unit), status: 'unknown' }
}

function resolveStageStart(lesson: Lesson, start: Trigger, previous?: Stage): ResolvedReference {
  const units = sceneUnits(lesson.scene)
  if (start.kind === 'afterPrevious') {
    if (!previous) return missing()
    const duration = resolveStatementQuantity(lesson, start.minutes, units.time)
    if (duration.status === 'missing') return duration
    const anchor = previous.docked ? tr('стоянки у берега', 'the stop at the bank') : tr('предыдущего этапа', 'the previous stage')
    if (duration.status === 'resolved' && resolveQuantity(start.minutes, lesson.parameters, units.time).cmp(0) === 0) {
      return resolved(tr('сразу после начала {{0}}', 'as soon as {{0}} begins', anchor))
    }
    return {...duration, text:tr('через {{0}} после начала {{1}}', '{{0}} after the start of {{1}}', duration.text, anchor)}
  }
  if (start.kind === 'time') {
    const time = resolveStatementQuantity(lesson, start.minutes, units.time)
    if (time.status === 'missing') return time
    if (time.status === 'resolved' && resolveQuantity(start.minutes, lesson.parameters, units.time).cmp(0) === 0) {
      return resolved(tr('в начале отсчёта', 'at the start'))
    }
    return { ...time, text: tr('через {{0}} от начала отсчёта', '{{0}} after the start', time.text) }
  }

  const actor = lesson.scene.actors.find((entry) => entry.id === start.actorId)
  if (!actor) return missing()
  if (start.kind === 'reaches') {
    const mark = lesson.scene.landmarks.find((entry) => entry.id === start.markId)
    if (usesPreviousStatementWording()) {
      return mark ? resolved(tr('в момент, когда участник «{{0}}» достигнет отметки «{{1}}»',
        'when {{0}} reaches landmark {{1}}', actor.name, mark.label)) : missing()
    }
    return mark ? resolved(tr('когда {{0}} достигнет отметки «{{1}}»', 'when {{0}} reaches landmark {{1}}', statementSubjectName(lesson, actor), mark.label)) : missing()
  }
  const distance = resolveStatementQuantity(lesson, start.distance, units.quantity)
  if (distance.status === 'missing') return distance
  if (usesPreviousStatementWording()) return {...distance, text:tr(
    'в момент, когда участник «{{0}}» пройдёт суммарно {{1}}', 'when {{0}} has travelled a total of {{1}}', actor.name, distance.text)}
  const text = lesson.scene.environment === 'tank'
    ? tr('когда через «{{0}}» пройдёт {{1}} воды', 'when a total of {{1}} of water has flowed through {{0}}', actor.name, distance.text)
    : lesson.scene.environment === 'work'
      ? tr('когда суммарный объём работы участника «{{0}}» достигнет {{1}}', 'when the total work done by {{0}} reaches {{1}}', actor.name, distance.text)
      : tr('когда {{0}} пройдёт в общей сложности {{1}}', 'when {{0}} has travelled a total of {{1}}', statementSubjectName(lesson, actor), distance.text)
  return { ...distance, text }
}

type GraphStage = Stage & {graph:GraphSegment; start:{kind:'time'; minutes:string}}

function isGraphStage(stage?:Stage): stage is GraphStage {
  return !!stage?.graph && stage.start.kind === 'time' && typeof stage.start.minutes === 'string'
}

/** Adjacent graphical stages share one vertex only on the same ordinate axis. */
export function graphRunEnd(stages:readonly Stage[], first:number):number {
  let last = first
  while (last+1 < stages.length) {
    const left = stages[last], right = stages[last+1]
    if (!isGraphStage(left) || !isGraphStage(right) || left.graph.quantity !== right.graph.quantity ||
      q(left.graph.endMinutes).cmp(right.start.minutes) !== 0 || q(left.graph.to).cmp(right.graph.from) !== 0) break
    last++
  }
  return last
}

function graphRunText(lesson:Lesson, actor:Actor, first:number, untilStageId:string):ResolvedReference {
  const last = actor.stages.findIndex(stage => stage.id === untilStageId) - 1
  // A missing endpoint or detached interval needs the author's attention.
  if (last < first || last > graphRunEnd(actor.stages,first)) return missing()
  const stages = actor.stages.slice(first,last+1)
  if (!stages.every(isGraphStage)) return missing()
  const start = stages[0]
  const point = (minutes:string,value:string) => '(' + renderNumber(q(minutes)) + ' ' + displayUnit('min') + ', ' +
    renderNumber(q(value)) + ' ' + displayUnit(lesson.scene.unit) + ')'
  const points = [point(start.start.minutes,start.graph.from), ...stages.map(s => point(s.graph.endMinutes,s.graph.to))]
  const velocity = velocitySceneUnits(lesson.scene)
  const axis = start.graph.quantity === 'position'
    ? velocity ? tr('скорости v(t)', 'velocity v(t)') : tr('координаты x(t)', 'position x(t)')
    : velocity ? tr('суммарного изменения скорости', 'total variation in velocity') : tr('пути s(t)', 'distance travelled s(t)')
  const frame = ['river','lake'].includes(lesson.scene.environment) ? tr(' относительно берега', ' relative to the bank') : ''
  const who = appLocale() === 'ru' && actor.glyph === 'cyclist' && actor.name === 'Велосипедист'
    ? 'велосипедиста' : eventActorName(actor, lesson)
  const text = tr('График {{0}} {{1}}{{2}} проходит через точки {{3}} и {{4}}. Соседние точки соединены отрезками.',
    'The graph of {{0}} for {{1}}{{2}} passes through {{3}} and {{4}}. Consecutive points are joined by straight lines.',
    axis, who, frame, points.slice(0,-1).join(', '), points.at(-1)!)
  const directions = stages.flatMap(({start,graph}) => graph.direction === undefined ? [] : [
    tr('С {{0}} до {{1}} мин {{2}} {{3}}.', 'From {{0}} to {{1}} min, {{2}} {{3}}.',
      renderNumber(q(start.minutes)), renderNumber(q(graph.endMinutes)), velocity ? tr('скорость', 'velocity') : tr('координата', 'the coordinate'),
      graph.direction > 0 ? tr('возрастает', 'increases') : tr('убывает', 'decreases')),
  ])
  return resolved([text,...directions].join(' '))
}

// A return is a later visit to the original location after a stated visit elsewhere.
function returningBoat(lesson: Lesson, stageId: string) {
  const {scene, parameters} = lesson
  if (scene.environment !== 'river') return
  for (const boat of scene.actors.filter(a => a.glyph === 'boat')) {
    const index = boat.stages.findIndex(stage => stage.id === stageId)
    const start = boat.stages[index]?.start
    if (index < 2 || start?.kind !== 'reaches' || start.actorId !== boat.id) continue
    const home = scene.landmarks.find(mark => mark.id === start.markId)
    if (!home || !sameGivenQuantity(home.at, boat.initial, parameters, scene.unit)) continue
    const given = (at: Scalar) => parameterIds(at).every(id => parameters.some(p => p.id === id && p.given))
    if (!given(home.at)) continue
    const from = resolveQuantity(home.at, parameters, scene.unit)
    if (boat.stages.slice(1,index).some(({start}) => {
      if (start.kind !== 'reaches' || start.actorId !== boat.id) return false
      const mark = scene.landmarks.find(mark => mark.id === start.markId)
      return mark && given(mark.at) && resolveQuantity(mark.at, parameters, scene.unit).cmp(from) !== 0
    })) return {boat, home}
  }
}

export function resolveStatementAtom(lesson: Lesson, ref: StatementAtom, form?: StatementForm): ResolvedReference {
  switch (ref.kind) {
    case 'scene': {
      const scene = lesson.scene
      const units = sceneUnits(scene)
      if (ref.field === 'current') {
        return scene.environment === 'river'
          ? resolveStatementQuantity(lesson, scene.current ?? '0', units.rate, ref.absolute)
          : missing()
      }
      if (ref.field === 'extent') return resolveStatementQuantity(lesson, scene.extent, units.quantity)
      return isAccumulation(scene.environment)
        ? resolveStatementQuantity(lesson, scene.initialStock ?? '0', units.quantity)
        : missing()
    }
    case 'clockStart': {
      const clock = conventionalClockStart(lesson)
      return clock === undefined ? missing() : resolved(clock)
    }
    case 'eventFact': {
      const fact = lesson.eventFacts?.find(entry => entry.id === ref.factId)
      if (!fact) return missing()
      const stages = eventStages(lesson)
      const onset = (id: string) => stages.find(stage => stage.stageId === id)?.description
      if (fact.kind === 'elapsed') {
        const from = onset(fact.fromStageId)
        const to = onset(fact.toStageId)
        const amount = resolveStatementQuantity(lesson, fact.minutes, 'min')
        if (!from || !to || amount.status === 'missing') return missing()
        const boat = !usesPreviousStatementWording() && lesson.scene.actors.length === 1 && returningBoat(lesson, fact.toStageId)
        if (boat && boat.boat.stages[0].id === fact.fromStageId) return {...amount, text:tr(
          'Весь рейс от отправления до возвращения в исходный пункт занял {{0}}.',
          'The whole round trip, from departure to arrival back at the starting point, took {{0}}.', amount.text)}
        return {...amount, text: tr('От {{0}} до {{1}} прошло {{2}}.', 'The time from {{0}} to {{1}} is {{2}}.', from, to, amount.text)}
      }
      const to = onset(fact.stageId)
      const actor = lesson.scene.actors.find(actor => actor.id === fact.actorId)
      const amount = resolveStatementQuantity(lesson, fact.distance, lesson.scene.unit)
      if (!to || !actor || amount.status === 'missing') return missing()
      const boat = !usesPreviousStatementWording() && actor.glyph === 'raft' && returningBoat(lesson, fact.stageId)
      if (boat) return {...amount, text:tr('К моменту возвращения {{0}} {{3}} путь {{1}} составил {{2}}.',
        'By the time {{0}} was back {{4}}, {{1}} had travelled {{2}}.',
        eventActorName(boat.boat, lesson), eventActorName(actor, lesson), amount.text, landmarkPhrase(lesson,boat.home,'towardsPlace'), landmarkPhrase(lesson,boat.home,'atPlace'))}
      return {...amount, text: tr('К моменту {{0}} путь {{1}} составил {{2}}.', 'By {{0}}, {{1}} has travelled {{2}}.', to, eventActorName(actor, lesson), amount.text)}
    }
    case 'workComparisonSetup':
      return lesson.workComparison ? resolved(comparisonSetupText(lesson)) : missing()
    case 'workComparisonFact': {
      const fact = lesson.workComparison?.facts.find(fact => fact.id === ref.factId)
      return fact ? resolved(comparisonFactText(lesson, fact)) : missing()
    }
    case 'relation': {
      const relation = lesson.relations?.find(({ id }) => id === ref.relationId)
      if (!relation) return missing()
      const parameter = (id: string) => lesson.parameters.find((entry) => entry.id === id)
      const dependencies = [...parameterIds(relation.left), ...parameterIds(relation.right)].map(parameter)
      if (dependencies.some((entry) => !entry)) return missing()
      if (!usesPreviousStatementWording()) {
        const narrative = soloOrderRelationText(lesson, relation, (value, unit) => resolveStatementQuantity(lesson,value,unit).text)
        if (narrative) return {text:narrative, status:dependencies.every(entry => entry?.given) ? 'resolved' : 'unknown'}
      }
      const formula = (value: Scalar) => expression(normalizeScalar(value, lesson.parameters, relation.unit), parameter)
      const unit = displayUnit(relation.unit)
      const units = unit && (usesPreviousStatementWording() || unit !== '1') ? tr(...statementWording([' (единицы «{{0}}»)', ' (in {{0}})'], [' (в {{0}})', ' (in {{0}})']), unit) : ''
      const caption = relation.label ? relation.label + (!usesPreviousStatementWording() && /[.!?…]$/u.test(relation.label) ? ' ' : '. ') : ''
      const text = caption + tr(...statementWording(
        ['Дано равенство {{0}} = {{1}}{{2}}.', 'The given equality is {{0}} = {{1}}{{2}}.'],
        ['По условию {{0}} = {{1}}{{2}}.', 'We are given {{0}} = {{1}}{{2}}.'],
      ), formula(relation.left), formula(relation.right), units)
      return { text, status: dependencies.every((entry) => entry?.given) ? 'resolved' : 'unknown' }
    }
    case 'parameter': {
      const param = lesson.parameters.find((entry) => entry.id === ref.paramId)
      if (!param) return missing()
      if (ref.field === 'value') return resolveStatementQuantity(lesson, { param: ref.paramId }, param.unit, ref.absolute)
      if (ref.field === 'integer') {
        if (!param.domain?.integer) return resolved('')
        if (usesCurrentStatementWording() && lesson.scene.environment === 'work' && displayUnit(param.unit,'en') === 'item/h') {
          const actor = lesson.scene.actors.find(a => a.stages.some(stage => typeof stage.rate === 'object' && 'param' in stage.rate && stage.rate.param === param.id))
          if (actor?.name === tr('Лада одна','Lada alone') && param.label === tr('Производительность Лады','Lada’s hourly output'))
            return resolved(tr('За час Лада изготавливает целое число деталей.', 'Lada makes a whole number of parts per hour.'))
        }
        const unit = param.unit && param.unit !== '1' ? tr(...statementWording([' в {{0}}', ' in {{0}}'], [' (в {{0}})', ' (in {{0}})']), displayUnit(param.unit)) : ''
        if (usesPreviousStatementWording()) return resolved(tr('{{0}} принимает целые значения{{1}}.',
          '{{0}} takes integer values{{1}}.', param.label, unit))
        return resolved(tr('{{0}}{{1}} — целое число.', '{{0}}{{1}} is an integer.', symbol(param.label), unit))
      }
      return resolved(ref.field === 'unit' ? displayUnit(param.unit) : param.label)
    }
    case 'actor': {
      const actor = lesson.scene.actors.find((entry) => entry.id === ref.actorId)
      if (!actor) return missing()
      if (!form) return resolved(actor.name)
      const name = statementSubjectName(lesson,actor)
      if (appLocale() === 'ru' && (form === 'genitive' || form === 'dative')) {
        const cases: Record<string, [string,string]> = {плот:['плота','плоту'], катер:['катера','катеру'], лодка:['лодки','лодке']}
        const inflected = name !== actor.name && cases[name]
        return resolved(inflected ? inflected[form === 'genitive' ? 0 : 1] :
          tr(form === 'genitive' ? 'участника «{{0}}»' : 'участнику «{{0}}»', '{{0}}', actor.name))
      }
      if (form === 'opening') return resolved(name === actor.name ? actor.name : name[0].toUpperCase() + name.slice(1))
      if (form !== 'indefinite' || appLocale() !== 'en' || !name.startsWith('the ') || name === actor.name) return resolved(name)
      const role = name.slice(4)
      return resolved((/^[aeiou]/iu.test(role) ? 'an ' : 'a ') + role)
    }
    case 'landmark': {
      const mark = lesson.scene.landmarks.find((entry) => entry.id === ref.markId)
      if (!mark) return missing()
      if (ref.field === 'name' && (form === 'fromPlace' || form === 'towardsPlace' || form === 'atPlace' || form === 'placeTitle' || form === 'ofPlace')) return resolved(landmarkPhrase(lesson,mark,form))
      if (ref.field === 'name') return resolved(form === 'place' && !/^[\p{L}\d]$/u.test(mark.label)
        ? tr('«{{0}}»', '“{{0}}”', mark.label) : mark.label)
      const coordinate = resolveStatementQuantity(lesson, mark.at, lesson.scene.unit)
      if (coordinate.status === 'unknown' && typeof mark.at === 'object' && 'param' in mark.at) {
        const id = mark.at.param
        const parameter = lesson.parameters.find(entry => entry.id === id)!
        // A descriptive label can simply repeat the name of the field.
        if (['Координата отметки ', 'Coordinate of marker ', 'Coordinate of landmark '].some(prefix => coordinateLabel(parameter.label) === coordinateLabel(prefix + mark.label))) {
          return { ...coordinate, text: withUnit('?', parameter.unit || lesson.scene.unit) }
        }
      }
      return coordinate
    }
    case 'stage': {
      const actor = lesson.scene.actors.find((entry) => entry.id === ref.actorId)
      const stage = actor?.stages.find((entry) => entry.id === ref.stageId)
      if (!actor || !stage) return missing()
      if (ref.field === 'graph') {
        if (ref.untilStageId !== undefined) return graphRunText(lesson,actor,actor.stages.indexOf(stage),ref.untilStageId)
        if (!stage.graph || stage.start.kind !== 'time' || typeof stage.start.minutes !== 'string') return missing()
        const g = stage.graph
        const unit = displayUnit(lesson.scene.unit)
        const velocity = velocitySceneUnits(lesson.scene)
        const symbol = g.quantity === 'position' ? velocity ? 'v(t)' : 'x(t)' : 's(t)'
        const axis = g.quantity === 'position'
          ? velocity ? tr('скорость', 'velocity') : tr('координата', 'position')
          : velocity ? tr('суммарное изменение скорости', 'total variation in velocity') : tr('накопленный путь', 'total distance travelled')
        const frame = lesson.scene.environment === 'river' || lesson.scene.environment === 'lake' ? tr(' относительно берега', ' relative to the bank') : ''
        const point = (minutes: string, value: string) => '(' + renderNumber(q(minutes)) + ' ' + displayUnit('min') + ', ' + renderNumber(q(value)) + ' ' + unit + ')'
        const direction = g.direction === undefined ? '' : g.direction > 0
          ? velocity ? tr(' Скорость возрастает.', ' Velocity increases.') : tr(' Направление движения — в сторону роста координаты.', ' The coordinate increases.')
          : velocity ? tr(' Скорость убывает.', ' Velocity decreases.') : tr(' Направление движения — в сторону уменьшения координаты.', ' The coordinate decreases.')
        return resolved(tr('График {{0}} участника «{{1}}» ({{2}}{{3}}) — отрезок с вершинами {{4}} и {{5}}.{{6}}',
          'The graph of {{0}} for {{1}} ({{2}}{{3}}) is a straight line segment from {{4}} to {{5}}.{{6}}',
          symbol, actor.name, axis, frame, point(stage.start.minutes, g.from), point(g.endMinutes, g.to), direction))
      }
      if (ref.field === 'rate') return resolveStatementQuantity(lesson, stage.rate, sceneUnits(lesson.scene).rate, ref.absolute)
      const onset = resolveStageStart(lesson, stage.start, actor.stages[actor.stages.indexOf(stage) - 1])
      if (form !== 'opening' || onset.status === 'missing') return onset
      if (stage.start.kind === 'time') {
        const time = resolveStatementQuantity(lesson, stage.start.minutes, sceneUnits(lesson.scene).time)
        if (time.status === 'resolved' && resolveQuantity(stage.start.minutes,lesson.parameters,sceneUnits(lesson.scene).time).cmp(0) === 0)
          return resolved(tr('В начале пути','At the start,'))
        return {...time, text:tr('Через {{0}} после старта', '{{0}} after the start,', time.text)}
      }
      if (stage.start.kind === 'reaches') {
        const start = stage.start
        const traveller = lesson.scene.actors.find(candidate => candidate.id === start.actorId)
        const place = resolveStatementAtom(lesson,{kind:'landmark',markId:start.markId,field:'name'},'place')
        if (traveller && place.status === 'resolved') return resolved(tr('Когда {{0}} окажется в пункте {{1}},', 'When {{0}} reaches point {{1}},',
          statementSubjectName(lesson,traveller),place.text))
      }
      const comma = stage.start.kind === 'afterPrevious' ? tr('', ',') : ','
      return {...onset, text:onset.text.slice(0,1).toUpperCase() + onset.text.slice(1) + comma}
    }
  }
}

export function statementReferenceOptions(lesson: Lesson): StatementReferenceOption[] {
  const result: StatementReferenceOption[] = []
  const append = (group: string, label: string, reference: StatementReference) => {
    result.push({ key: JSON.stringify(reference), label, group, reference })
  }
  for (const { id: paramId, label, unit, domain } of lesson.parameters) {
    append(tr('Величины', 'Quantities'), label + tr(' — значение', ' — value'), { kind: 'parameter', paramId, field: 'value' })
    append(tr('Величины', 'Quantities'), label + tr(' — название', ' — label'), { kind: 'parameter', paramId, field: 'label' })
    if (domain?.integer) append(tr('Величины', 'Quantities'), label + tr(' — целочисленность', ' — integer constraint'), {kind:'parameter',paramId,field:'integer'})
    if (unit) append(tr('Величины', 'Quantities'), label + tr(' — единица измерения', ' — unit'), { kind: 'parameter', paramId, field: 'unit' })
  }
  for (const { id: actorId, name } of lesson.scene.actors) {
    append(tr('Участники', 'Participants'), name + tr(' — имя', ' — name'), { kind: 'actor', actorId })
  }
  for (const { id: markId, label } of lesson.scene.landmarks) {
    append(tr('Отметки', 'Landmarks'), label + tr(' — название', ' — label'), { kind: 'landmark', markId, field: 'name' })
    append(tr('Отметки', 'Landmarks'), label + tr(' — координата', ' — coordinate'), { kind: 'landmark', markId, field: 'coordinate' })
  }
  for (const { id: actorId, name, stages } of lesson.scene.actors) {
    stages.forEach(({ id: stageId, graph }, index) => {
      const label = name + tr(' · этап ', ' · stage ') + (index + 1)
      if (graph) append(tr('Этапы', 'Stages'), label + tr(' — графическое условие', ' — graph segment'), { kind: 'stage', actorId, stageId, field: 'graph' })
      else append(tr('Этапы', 'Stages'), label + ' — ' + rateName(lesson.scene), { kind: 'stage', actorId, stageId, field: 'rate' })
      append(tr('Этапы', 'Stages'), label + tr(' — начало', ' — start'), { kind: 'stage', actorId, stageId, field: 'start' })
    })
    for (let i=0; i<stages.length; i++) {
      if (!stages[i].graph) continue
      const end = graphRunEnd(stages,i)
      const next = stages[end+1]
      const axis = stages[i].graph?.quantity === 'position' ? 'x(t)' : 's(t)'
      const label = i === end ? tr('этап ', 'stage ') + (i+1) : tr('этапы ', 'stages ') + (i+1) + '–' + (end+1)
      if (next) append(tr('Графики', 'Graphs'),name + ' · ' + axis + ' · ' + label,
        {kind:'stage',actorId,stageId:stages[i].id,field:'graph',untilStageId:next.id})
      i=end
    }
  }
  append(tr('Сцена', 'Scene'), extentName(lesson.scene), { kind: 'scene', field: 'extent' })
  if (lesson.scene.environment === 'river') append(tr('Сцена', 'Scene'), tr('Скорость течения', 'Current speed'), { kind: 'scene', field: 'current' })
  if (isAccumulation(lesson.scene.environment)) append(tr('Сцена', 'Scene'), initialStockName(lesson.scene), { kind: 'scene', field: 'initialStock' })
  if (conventionalClockStart(lesson) !== undefined) append(tr('Сцена', 'Scene'), tr('Начальное время на часах', 'Initial clock reading'), { kind: 'clockStart' })
  lesson.relations?.forEach(({ id: relationId }, index) => {
    append(tr('Равенства', 'Equalities'), tr('Равенство ', 'Equality ') + (index + 1), { kind: 'relation', relationId })
  })
  lesson.eventFacts?.forEach((fact, index) => {
    append(tr('Данные о событиях', 'Event facts'), (index + 1) + '. ' + (fact.kind === 'elapsed' ? tr('Время между событиями', 'Elapsed time between events') : tr('Путь к событию', 'Distance travelled by an event')),
      {kind: 'eventFact', factId: fact.id})
  })
  if (lesson.workComparison) {
    append(tr('Опыты', 'Trials'), tr('Общие условия опытов', 'Shared trial conditions'), {kind:'workComparisonSetup'})
    lesson.workComparison.facts.forEach((fact, i) => append(tr('Опыты', 'Trials'), tr('Измерение ', 'Measurement ') + (i + 1),
      {kind:'workComparisonFact', factId:fact.id}))
  }
  append(tr('Задача', 'Problem'), tr('Вопрос задачи', 'Question'), { kind: 'question' })
  return result
}
