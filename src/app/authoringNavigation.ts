import { tr } from '../i18n/messages'
import { isCyclic, parameterIds, type Lesson, type Parameter, type Scalar } from '../domain/model'
import { workerForOrderRate } from '../domain/workRate'
import { isSimpleQuantitySymbol, type StatementReference } from '../content/statementNodes'
import { domainErrorSummary, DomainError } from '../domain/errors'

export const sections = ['Сцена', 'Участники', 'Отметки', 'Величины', 'Равенства', 'Вопрос'] as const
export type Section = typeof sections[number]

const sectionLabels: Record<Section, string> = {
  Сцена: 'Scene', Участники: 'Participants', Отметки: 'Landmarks',
  Величины: 'Quantities', Равенства: 'Equations', Вопрос: 'Question',
}

export function sectionLabel(section: Section) {
  return tr(section, sectionLabels[section])
}
export interface Destination {
  section: Section
  path?: string
  actor?: string
  parameter?: string
}
interface Use extends Destination { label: string; direct?: boolean }

export function extentName(scene: Lesson['scene']) {
  switch (scene.environment) {
    case 'ring': return tr('Длина полного круга', 'Lap length')
    case 'clock': return tr('Полный оборот', 'Full turn')
    case 'work': return tr('Объём заказа', 'Job size')
    case 'tank': return tr('Вместимость бассейна', 'Tank capacity')
    default: return tr('Длина маршрута', 'Route length')
  }
}

export const rateLabel: Record<Lesson['scene']['environment'], string> = {
  get road() { return tr('скорость', 'speed') },
  get rail() { return this.road },
  get river() { return tr('скорость относительно воды', 'speed through water') },
  get lake() { return this.river },
  get ring() { return tr('скорость на трассе', 'track speed') },
  get clock() { return tr('скорость вращения', 'rotation rate') },
  get work() { return tr('производительность', 'work rate') },
  get tank() { return tr('расход', 'flow rate') },
}

export function initialStockName(scene: Lesson['scene']) {
  return scene.environment === 'tank' ? tr('Воды в начале', 'Initial water volume') : tr('Выполнено в начале', 'Work already completed')
}

export function statementSourceDestination(lesson: Lesson, ref: StatementReference): Destination | undefined {
  function source(value: Scalar | undefined, field: Destination): Destination {
    if (typeof value === 'object' && 'param' in value)
      return {section:'Величины', parameter:value.param, path:value.param + '.value'}
    return field
  }
  switch (ref.kind) {
    case 'parameter':
      return {section:'Величины', parameter:ref.paramId, path:ref.paramId + '.' + ref.field}
    case 'scene':
      return source(lesson.scene[ref.field], {section:'Сцена', path:ref.field})
    case 'clockStart':
      return {section:'Сцена', path:'clockStart'}
    case 'actor':
      return {section:'Участники', actor:ref.actorId, path:ref.actorId + '.name'}
    case 'landmark': {
      const mark = lesson.scene.landmarks.find(mark => mark.id === ref.markId)
      if (!mark) return
      const field: Destination = {section:'Отметки', path:ref.markId + (ref.field === 'name' ? '.label' : '.at')}
      return ref.field === 'coordinate' ? source(mark.at, field) : field
    }
    case 'stage': {
      const stage = lesson.scene.actors.find(actor => actor.id === ref.actorId)?.stages.find(stage => stage.id === ref.stageId)
      if (!stage) return
      const field = (name: string): Destination => ({section:'Участники', actor:ref.actorId, path:ref.stageId + '.' + name})
      if (stage.graph || ref.field === 'graph') return field('rate')
      if (ref.field === 'rate') return source(stage.rate, field('rate'))
      if ('minutes' in stage.start) return source(stage.start.minutes, field('minutes'))
      if (stage.start.kind === 'distance') return source(stage.start.distance, field('distance'))
      return field('start')
    }
    case 'relation':
      return {section:'Равенства', path:ref.relationId + '.left'}
    case 'eventFact': {
      const fact = lesson.eventFacts?.find(fact => fact.id === ref.factId)
      return fact && {section:'Равенства', path:fact.id + (fact.kind === 'elapsed' ? '.minutes' : '.distance')}
    }
    case 'workComparisonSetup':
      return {section:'Сцена', path:'extent'}
    case 'workComparisonFact':
      return {section:'Равенства', path:ref.factId + '.value'}
    case 'question':
      return {section:'Вопрос', path:'question.kind'}
  }
}

export function parameterUses(lesson: Lesson, id: string): Use[] {
  const { scene, question } = lesson
  const uses: Use[] = []
  function add(value: Scalar | undefined, section: Section, path: string, label: string, actor?: string) {
    if (value === undefined || !parameterIds(value).includes(id)) return
    const direct = typeof value === 'object' && 'param' in value
    uses.push({section, path, label, actor, direct})
  }
  add(scene.extent, 'Сцена', 'extent', extentName(scene))
  add(scene.repeatRoute?.returnMinutes, 'Сцена', 'repeatRoute.returnMinutes', tr('Время на обратный путь', 'Time for the return leg'))
  add(scene.current, 'Сцена', 'current', tr('Скорость течения', 'Current speed'))
  if (!scene.independentStocks) add(scene.initialStock, 'Сцена', 'initialStock', tr('Начальное количество', 'Starting amount'))
  for (const mark of scene.landmarks) add(mark.at, 'Отметки', mark.id + '.at', tr('Отметка «{{0}}» · координата', 'Landmark “{{0}}” · coordinate', mark.label))
  for (const actor of scene.actors) {
    function field(value: Scalar | undefined, path: string, label: string) {
      add(value, 'Участники', path, actor.name + ' · ' + label, actor.id)
    }
    field(actor.initial, actor.id + '.initial', tr('начальное положение', 'starting position'))
    field(actor.current, actor.id + '.current', tr('скорость течения в этом опыте', 'current speed in this trial'))
    field(actor.length, actor.id + '.length', tr('длина', 'length'))
    actor.stages.forEach(({id, rate, start}, i) => {
      const stage = actor.stages.length > 1 ? tr('этап {{0}} · ', 'stage {{0}} · ', i + 1) : ''
      field(rate, id + '.rate', stage + rateLabel[scene.environment])
      if (start.kind === 'time') field(start.minutes, id + '.minutes', stage + tr('время начала', 'start time'))
      if (start.kind === 'afterPrevious') field(start.minutes, id + '.minutes', stage + tr('длительность предыдущего этапа', 'previous stage duration'))
      if (start.kind === 'distance') field(start.distance, id + '.distance', stage + tr('путь', 'distance traveled'))
    })
  }
  lesson.relations?.forEach((relation, i) => {
    const label = tr('Равенство {{0}} · ', 'Equation {{0}} · ', i + 1)
    add(relation.left, 'Равенства', relation.id + '.left', label + tr('левая часть', 'left side'))
    add(relation.right, 'Равенства', relation.id + '.right', label + tr('правая часть', 'right side'))
  })
  lesson.eventFacts?.forEach((fact, index) => {
    const label = tr('Данные о событии {{0}} · ', 'Event given {{0}} · ', index + 1)
    if (fact.kind === 'elapsed') add(fact.minutes, 'Равенства', fact.id + '.minutes', label + tr('время', 'time'))
    else add(fact.distance, 'Равенства', fact.id + '.distance', label + tr('путь', 'distance traveled'))
  })
  if (question.kind === 'parameter' && question.paramId === id)
    uses.push({section: 'Вопрос', path: 'question.paramId', label: tr('Искомая величина', 'Quantity to find')})
  if (question.kind === 'averageSpeed') {
    add(question.fromMinutes, 'Вопрос', 'question.fromMinutes', tr('Вопрос · начало промежутка', 'Question · interval start'))
    if ('toMinutes' in question) add(question.toMinutes, 'Вопрос', 'question.toMinutes', tr('Вопрос · конец промежутка', 'Question · interval end'))
  }
  if ('minutes' in question) add(question.minutes, 'Вопрос', 'question.minutes', tr('Вопрос · момент времени', 'Question · time'))
  if (question.kind === 'stockTarget') add(question.target, 'Вопрос', 'question.target', tr('Вопрос · нужное количество', 'Question · target amount'))
  if ('afterMinutes' in question)
    add(question.afterMinutes, 'Вопрос', 'question.afterMinutes', tr('Вопрос · начало отсчёта', 'Question · start of measurement'))
  if (question.kind === 'firstCoincidence')
    add(question.separation, 'Вопрос', 'question.separation', isCyclic(scene.environment) ? tr('Вопрос · расстояние по дуге', 'Question · distance along the arc') : tr('Вопрос · расстояние между участниками', 'Question · distance between participants'))
  return uses
}

export function quantityCardLabel(lesson: Lesson, parameter: Parameter): string {
  const {label} = parameter
  if (parameter.given || !isSimpleQuantitySymbol(label)) return label
  if (parameter.role === 'duration' && lesson.scene.environment === 'work') {
    const order = lesson.scene.extent
    const worker = workerForOrderRate(lesson.scene, order, {op:'div', left:order, right:{param:parameter.id}})
    if (worker) return label + ' — ' + worker.name + tr(' · время на весь заказ', ' · time to complete the job')
  }
  const use = parameterUses(lesson, parameter.id).find(entry =>
    entry.direct && (entry.section === 'Сцена' || entry.section === 'Участники' || entry.section === 'Отметки'))
  const meaning = use?.label ?? (parameter.role === 'duration' ? tr('длительность', 'duration') : undefined)
  return meaning ? label + ' — ' + meaning : label
}

export { domainErrorSummary as fieldErrorSummary }

export function errorDestination(error: unknown, draft: Lesson): Destination | undefined {
  if (!(error instanceof DomainError)) return
  const path = error.field ?? error.detail.split(' · ')[0]
  const matches = (id: string) => path === id || path.startsWith(id + '.')
  if (matches('question')) return {section: 'Вопрос', path}
  if (error.code === 'bridge' && !draft.scene.landmarks.some(mark => matches(mark.id))) {
    const mark = draft.scene.landmarks.find(m => m.role)
    return {section: 'Отметки', path: mark && mark.id + '.role'}
  }
  if (error.code === 'passageMarks') return {section: 'Вопрос', path: 'question.exitMarkId'}
  const parameter = draft.parameters.find(p => matches(p.id))
  if (parameter) return {section: 'Величины', parameter: parameter.id, path: path === parameter.id
    ? parameter.id + (error.code === 'unit' ? '.unit' : error.code === 'bounds' ? '.min' : '.value') : path}
  if (draft.scene.landmarks.some(m => matches(m.id))) return {section: 'Отметки', path}
  for (const actor of draft.scene.actors) {
    if (matches(actor.id)) return {section: 'Участники', actor: actor.id, path}
    const stage = actor.stages.find(s => matches(s.id) || (error.code === 'simultaneous' && error.detail.split(', ').includes(s.id)))
    if (stage) return {section: 'Участники', actor: actor.id, path: matches(stage.id) && path !== stage.id ? path : stage.id + '.start'}
  }
  if (draft.relations?.some(r => matches(r.id)) || draft.eventFacts?.some(fact => matches(fact.id))) return {section: 'Равенства', path}
  if (draft.observations?.some(o => matches(o.id))) {
    if (error.code === 'outside') return {section: 'Сцена', path: 'duration'}
    if (error.code === 'medium') return {section: 'Сцена', path: 'environment'}
  }
  if (['extent','duration','current','initialStock','environment','unit','lesson.title','period','finiteWork'].includes(path)) return {section: 'Сцена', path}
}
