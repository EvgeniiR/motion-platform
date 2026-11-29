import { eventActorName, eventStages } from './eventStage'
import { comparisonFactText, comparisonSetupText } from './workComparisonText'
import { conventionalClockStart } from '../domain/clock'
import { isAccumulation, parameterDomain, parameterIds, type Actor, type GraphSegment, type Lesson, type Parameter, type Scalar, type Stage, type Trigger } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { displayUnit, normalizeScalar, resolveQuantity, sceneUnits } from '../domain/units'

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

export type StatementNode =
  | { id: string; kind: 'text'; text: string }
  | { id: string; kind: 'reference'; reference: StatementReference }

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
      exactKeys(node, ['id', 'kind', 'reference'])
      return { id, kind: 'reference', reference: readReference(node.reference) }
    }
    return formatError()
  })
  return { version: 1, nodes }
}

const operations = { add: '+', sub: '−', mul: '·', div: '/' } as const

function withUnit(value: string, unit: string): string {
  if (unit === '1') return value
  const label = displayUnit(unit)
  return label === '°' || label === '%' || !label ? value + label : value + ' ' + label
}

function renderNumber(value: Rational): string {
  return value.toString().replace('-', '−')
}

function symbol(label: string): string {
  return /\s/u.test(label) ? '«' + label + '»' : label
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

const missing = { text: '[ссылка недоступна]', status: 'missing' } as const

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
  if (dependencies.some((entry) => !entry)) return missing

  function formatMagnitude(value: Rational): string {
    return renderNumber(absolute ? value.abs() : value)
  }

  if (typeof value === 'object' && 'param' in value) {
    const entry = parameter(value.param)!
    if (entry.given) return resolved(withUnit(formatMagnitude(q(entry.value)), entry.unit || unit))
  }

  if (dependencies.every((entry) => entry?.given)) {
    return resolved(withUnit(formatMagnitude(resolveQuantity(value, parameters, unit)), unit))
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
    if (!previous) return missing
    const duration = resolveStatementQuantity(lesson, start.minutes, units.time)
    if (duration.status === 'missing') return duration
    const anchor = previous.docked ? 'стоянки у берега' : 'предыдущего этапа'
    if (duration.status === 'resolved' && resolveQuantity(start.minutes, lesson.parameters, units.time).cmp(0) === 0) {
      return resolved('сразу после начала ' + anchor)
    }
    return {...duration, text:'через ' + duration.text + ' после начала ' + anchor}
  }
  if (start.kind === 'time') {
    const time = resolveStatementQuantity(lesson, start.minutes, units.time)
    if (time.status === 'missing') return time
    if (time.status === 'resolved' && resolveQuantity(start.minutes, lesson.parameters, units.time).cmp(0) === 0) {
      return resolved('в начале отсчёта')
    }
    return { ...time, text: 'через ' + time.text + ' от начала отсчёта' }
  }

  const actor = lesson.scene.actors.find((entry) => entry.id === start.actorId)
  if (!actor) return missing
  const prefix = 'в момент, когда участник «' + actor.name + '»'
  if (start.kind === 'reaches') {
    const mark = lesson.scene.landmarks.find((entry) => entry.id === start.markId)
    return mark ? resolved(prefix + ' достигнет отметки «' + mark.label + '»') : missing
  }
  const distance = resolveStatementQuantity(lesson, start.distance, units.quantity)
  return distance.status === 'missing' ? distance : { ...distance, text: prefix + ' пройдёт суммарно ' + distance.text }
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
  if (last < first || last > graphRunEnd(actor.stages,first)) return missing
  const stages = actor.stages.slice(first,last+1)
  if (!stages.every(isGraphStage)) return missing
  const start = stages[0]
  const point = (minutes:string,value:string) => '(' + renderNumber(q(minutes)) + ' мин, ' +
    renderNumber(q(value)) + ' ' + displayUnit(lesson.scene.unit) + ')'
  const points = [point(start.start.minutes,start.graph.from), ...stages.map(s => point(s.graph.endMinutes,s.graph.to))]
  const axis = start.graph.quantity === 'position' ? 'координаты x(t)' : 'пути s(t)'
  const frame = ['river','lake'].includes(lesson.scene.environment) ? ' относительно берега' : ''
  const who = actor.glyph === 'cyclist' && actor.name === 'Велосипедист' ? 'велосипедиста' : eventActorName(actor)
  const text = 'График ' + axis + ' ' + who + frame + ' проходит через точки ' +
    points.slice(0,-1).join(', ') + ' и ' + points.at(-1) + '. Соседние точки соединены отрезками.'
  const directions = stages.flatMap(({start,graph}) => graph.direction === undefined ? [] : [
    'С ' + renderNumber(q(start.minutes)) + ' до ' + renderNumber(q(graph.endMinutes)) +
    ' мин координата ' + (graph.direction > 0 ? 'возрастает.' : 'убывает.'),
  ])
  return resolved([text,...directions].join(' '))
}

export function resolveStatementAtom(lesson: Lesson, ref: StatementAtom): ResolvedReference {
  switch (ref.kind) {
    case 'scene': {
      const scene = lesson.scene
      const units = sceneUnits(scene)
      if (ref.field === 'current') {
        return scene.environment === 'river'
          ? resolveStatementQuantity(lesson, scene.current ?? '0', units.rate, ref.absolute)
          : missing
      }
      if (ref.field === 'extent') return resolveStatementQuantity(lesson, scene.extent, units.quantity)
      return isAccumulation(scene.environment)
        ? resolveStatementQuantity(lesson, scene.initialStock ?? '0', units.quantity)
        : missing
    }
    case 'clockStart': {
      const clock = conventionalClockStart(lesson)
      return clock === undefined ? missing : resolved(clock)
    }
    case 'eventFact': {
      const fact = lesson.eventFacts?.find(entry => entry.id === ref.factId)
      if (!fact) return missing
      const stages = eventStages(lesson)
      const onset = (id: string) => stages.find(stage => stage.stageId === id)?.description
      if (fact.kind === 'elapsed') {
        const from = onset(fact.fromStageId)
        const to = onset(fact.toStageId)
        const amount = resolveStatementQuantity(lesson, fact.minutes, 'min')
        if (!from || !to || amount.status === 'missing') return missing
        return {...amount, text: 'От ' + from + ' до ' + to + ' прошло ' + amount.text + '.'}
      }
      const to = onset(fact.stageId)
      const actor = lesson.scene.actors.find(actor => actor.id === fact.actorId)
      const amount = resolveStatementQuantity(lesson, fact.distance, lesson.scene.unit)
      if (!to || !actor || amount.status === 'missing') return missing
      return {...amount, text: 'К моменту ' + to + ' путь ' + eventActorName(actor) + ' составил ' + amount.text + '.'}
    }
    case 'workComparisonSetup':
      return lesson.workComparison ? resolved(comparisonSetupText(lesson)) : missing
    case 'workComparisonFact': {
      const fact = lesson.workComparison?.facts.find(fact => fact.id === ref.factId)
      return fact ? resolved(comparisonFactText(lesson, fact)) : missing
    }
    case 'relation': {
      const relation = lesson.relations?.find(({ id }) => id === ref.relationId)
      if (!relation) return missing
      const parameter = (id: string) => lesson.parameters.find((entry) => entry.id === id)
      const dependencies = [...parameterIds(relation.left), ...parameterIds(relation.right)].map(parameter)
      if (dependencies.some((entry) => !entry)) return missing
      const formula = (value: Scalar) => expression(normalizeScalar(value, lesson.parameters, relation.unit), parameter)
      const unit = displayUnit(relation.unit)
      const text = (relation.label ? relation.label + '. ' : '') + 'Дано равенство ' + formula(relation.left) + ' = ' + formula(relation.right) +
        (unit ? ' (единицы «' + unit + '»)' : '') + '.'
      return { text, status: dependencies.every((entry) => entry?.given) ? 'resolved' : 'unknown' }
    }
    case 'parameter': {
      const param = lesson.parameters.find((entry) => entry.id === ref.paramId)
      if (!param) return missing
      if (ref.field === 'value') return resolveStatementQuantity(lesson, { param: ref.paramId }, param.unit, ref.absolute)
      if (ref.field === 'integer') return resolved(param.domain?.integer
        ? param.label + ' принимает целые значения' + (param.unit && param.unit !== '1' ? ' в ' + displayUnit(param.unit) : '') + '.'
        : '')
      return resolved(ref.field === 'unit' ? displayUnit(param.unit) : param.label)
    }
    case 'actor': {
      const actor = lesson.scene.actors.find((entry) => entry.id === ref.actorId)
      return actor ? resolved(actor.name) : missing
    }
    case 'landmark': {
      const mark = lesson.scene.landmarks.find((entry) => entry.id === ref.markId)
      if (!mark) return missing
      if (ref.field === 'name') return resolved(mark.label)
      const coordinate = resolveStatementQuantity(lesson, mark.at, lesson.scene.unit)
      if (coordinate.status === 'unknown' && typeof mark.at === 'object' && 'param' in mark.at) {
        const id = mark.at.param
        const parameter = lesson.parameters.find(entry => entry.id === id)!
        // A descriptive label can simply repeat the name of the field.
        if (coordinateLabel(parameter.label) === coordinateLabel('Координата отметки ' + mark.label)) {
          return { ...coordinate, text: withUnit('?', parameter.unit || lesson.scene.unit) }
        }
      }
      return coordinate
    }
    case 'stage': {
      const actor = lesson.scene.actors.find((entry) => entry.id === ref.actorId)
      const stage = actor?.stages.find((entry) => entry.id === ref.stageId)
      if (!actor || !stage) return missing
      if (ref.field === 'graph') {
        if (ref.untilStageId !== undefined) return graphRunText(lesson,actor,actor.stages.indexOf(stage),ref.untilStageId)
        if (!stage.graph || stage.start.kind !== 'time' || typeof stage.start.minutes !== 'string') return missing
        const g = stage.graph
        const unit = displayUnit(lesson.scene.unit)
        const symbol = g.quantity === 'position' ? 'x(t)' : 's(t)'
        const axis = g.quantity === 'position' ? 'координата' : 'накопленный путь'
        const frame = lesson.scene.environment === 'river' || lesson.scene.environment === 'lake' ? ' относительно берега' : ''
        const point = (minutes: string, value: string) => '(' + renderNumber(q(minutes)) + ' мин, ' + renderNumber(q(value)) + ' ' + unit + ')'
        const direction = g.direction === undefined ? '' : ' Направление движения — в сторону ' + (g.direction > 0 ? 'роста' : 'уменьшения') + ' координаты.'
        return resolved('График ' + symbol + ' участника «' + actor.name + '» (' + axis + frame + ') — отрезок с вершинами '
          + point(stage.start.minutes, g.from) + ' и ' + point(g.endMinutes, g.to) + '.' + direction)
      }
      return ref.field === 'start'
        ? resolveStageStart(lesson, stage.start, actor.stages[actor.stages.indexOf(stage) - 1])
        : resolveStatementQuantity(lesson, stage.rate, sceneUnits(lesson.scene).rate, ref.absolute)
    }
  }
}

export function statementReferenceOptions(lesson: Lesson): StatementReferenceOption[] {
  const result: StatementReferenceOption[] = []
  const append = (group: string, label: string, reference: StatementReference) => {
    result.push({ key: JSON.stringify(reference), label, group, reference })
  }
  for (const { id: paramId, label, unit, domain } of lesson.parameters) {
    append('Параметры', label + ' — значение', { kind: 'parameter', paramId, field: 'value' })
    append('Параметры', label + ' — название', { kind: 'parameter', paramId, field: 'label' })
    if (domain?.integer) append('Параметры', label + ' — целочисленность', {kind:'parameter',paramId,field:'integer'})
    if (unit) append('Параметры', label + ' — единица измерения', { kind: 'parameter', paramId, field: 'unit' })
  }
  for (const { id: actorId, name } of lesson.scene.actors) {
    append('Участники', name + ' — имя', { kind: 'actor', actorId })
  }
  for (const { id: markId, label } of lesson.scene.landmarks) {
    append('Отметки', label + ' — название', { kind: 'landmark', markId, field: 'name' })
    append('Отметки', label + ' — координата', { kind: 'landmark', markId, field: 'coordinate' })
  }
  for (const { id: actorId, name, stages } of lesson.scene.actors) {
    stages.forEach(({ id: stageId, graph }, index) => {
      const label = name + ' · этап ' + (index + 1)
      if (graph) append('Этапы', label + ' — графическое условие', { kind: 'stage', actorId, stageId, field: 'graph' })
      else append('Этапы', label + ' — темп', { kind: 'stage', actorId, stageId, field: 'rate' })
      append('Этапы', label + ' — начало', { kind: 'stage', actorId, stageId, field: 'start' })
    })
    for (let i=0; i<stages.length; i++) {
      if (!stages[i].graph) continue
      const end = graphRunEnd(stages,i)
      const next = stages[end+1]
      const axis = stages[i].graph?.quantity === 'position' ? 'x(t)' : 's(t)'
      const label = i === end ? 'этап ' + (i+1) : 'этапы ' + (i+1) + '–' + (end+1)
      if (next) append('Графики',name + ' · ' + axis + ' · ' + label,
        {kind:'stage',actorId,stageId:stages[i].id,field:'graph',untilStageId:next.id})
      i=end
    }
  }
  append('Сцена', 'Размер сцены', { kind: 'scene', field: 'extent' })
  if (lesson.scene.environment === 'river') append('Сцена', 'Скорость течения', { kind: 'scene', field: 'current' })
  if (isAccumulation(lesson.scene.environment)) append('Сцена', 'Начальный объём', { kind: 'scene', field: 'initialStock' })
  if (conventionalClockStart(lesson) !== undefined) append('Сцена', 'Начальное время на часах', { kind: 'clockStart' })
  lesson.relations?.forEach(({ id: relationId }, index) => {
    append('Равенства', 'Равенство ' + (index + 1), { kind: 'relation', relationId })
  })
  lesson.eventFacts?.forEach((fact, index) => {
    append('Данные о событиях', (index + 1) + '. ' + (fact.kind === 'elapsed' ? 'Время между событиями' : 'Путь к событию'),
      {kind: 'eventFact', factId: fact.id})
  })
  if (lesson.workComparison) {
    append('Опыты', 'Общие условия опытов', {kind:'workComparisonSetup'})
    lesson.workComparison.facts.forEach((fact, i) => append('Опыты', 'Измерение ' + (i + 1),
      {kind:'workComparisonFact', factId:fact.id}))
  }
  append('Задача', 'Вопрос задачи', { kind: 'question' })
  return result
}
