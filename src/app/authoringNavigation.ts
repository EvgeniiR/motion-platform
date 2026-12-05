import { tr } from '../i18n/messages'
import { isCyclic, parameterIds, type Lesson, type Parameter, type Scalar } from '../domain/model'
import { workerForOrderRate } from '../domain/workRate'
import { isSimpleQuantitySymbol, type StatementReference } from '../content/statementNodes'
import { extentName, rateName } from '../content/sceneVocabulary'
import { domainErrorSummary, DomainError } from '../domain/errors'

export { extentName, initialStockName } from '../content/sceneVocabulary'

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

export function landmarkUses({scene, question}: Lesson, id: string): Use[] {
  const uses: Use[] = []
  for (const actor of scene.actors) {
    actor.stages.forEach(({id:stageId, start}, index) => {
      if (start.kind === 'reaches' && start.markId === id) uses.push({
        section:'Участники', actor:actor.id, path:stageId + '.markId',
        label:tr('{{0}} · начало этапа {{1}}', '{{0}} · start of stage {{1}}', actor.name, index + 1),
      })
    })
  }
  if (scene.repeatRoute?.stopMarkId === id) uses.push({
    section:'Сцена', path:'repeatRoute.stopMarkId', label:tr('Конец повторов маршрута', 'End of route repetitions'),
  })
  if (question.kind === 'arrival' && question.markId === id && question.answerQuantity !== 'cycle') uses.push({
    section:'Вопрос', path:'question.markId', label:tr('Вопрос · отметка прибытия', 'Question · arrival landmark'),
  })
  if (question.kind === 'trainPassage') {
    if (question.entryMarkId === id) uses.push({
      section:'Вопрос', path:'question.entryMarkId', label:tr('Вопрос · отметка въезда', 'Question · entry landmark'),
    })
    if (question.exitMarkId === id) uses.push({
      section:'Вопрос', path:'question.exitMarkId', label:tr('Вопрос · отметка выезда', 'Question · exit landmark'),
    })
  }
  return uses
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
      field(rate, id + '.rate', stage + rateName(scene))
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

export function fieldErrorSummary(error: DomainError, draft: Lesson) {
  if (error.code === 'reference' || error.code === 'train') {
    const clock = draft.scene.environment === 'clock'
    switch (errorDestination(error, draft)?.path) {
      case 'question.actorId': return draft.question.kind === 'trainPassage'
        ? tr('Выберите поезд с заданной длиной.', 'Select a train with a specified length.')
        : tr('Выберите участника, о котором задан вопрос.', 'Select the participant for the question.')
      case 'question.firstId': return clock
        ? tr('Выберите первую стрелку.', 'Select the first hand.')
        : tr('Выберите первого участника.', 'Select the first participant.')
      case 'question.secondId': return clock
        ? tr('Выберите вторую стрелку.', 'Select the second hand.')
        : tr('Выберите второго участника.', 'Select the second participant.')
      case 'question.markId': return tr('Выберите отметку прибытия.', 'Select the arrival landmark.')
      case 'question.entryMarkId': return tr('Выберите отметку въезда.', 'Select the entry landmark.')
      case 'question.exitMarkId': return tr('Выберите отметку выезда.', 'Select the exit landmark.')
      case 'question.paramId': return tr('Выберите искомую величину.', 'Select the quantity to find.')
      case 'question.stageId': return tr('Выберите участок ломаной.', 'Select the graph segment.')
      case 'question.afterStageId': return tr('Выберите этап, после начала которого искать встречу.', 'Select the stage after whose start to look for the meeting.')
      case 'question.toStageId': return tr('Выберите этап или задайте время окончания промежутка.', 'Select a stage or enter when the interval ends.')
    }
  }
  if (error.code === 'shape') {
    const path = error.field ?? error.detail
    if (draft.relations?.some(relation => path === relation.id + '.right' && relation.right === ''))
      return tr('Заполните правую часть равенства.', 'Enter the right side of the equation.')
    if (draft.eventFacts?.some(fact => fact.kind === 'elapsed' && path === fact.id + '.minutes' && fact.minutes === ''))
      return tr('Укажите время между событиями.', 'Enter the time between the events.')
    if (draft.eventFacts?.some(fact => fact.kind === 'distanceAtStage' && path === fact.id + '.distance' && fact.distance === ''))
      return tr('Укажите путь к моменту события.', 'Enter the distance traveled by the time of the event.')
  }
  return domainErrorSummary(error)
}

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
  if (error.code === 'train') return {section: 'Вопрос', path: 'question.actorId'}
  const parameter = draft.parameters.find(p => matches(p.id))
  if (parameter) return {section: 'Величины', parameter: parameter.id, path: path === parameter.id
    ? parameter.id + (error.code === 'unit' ? '.unit' : error.code === 'bounds' ? '.min' : '.value') : path}
  if (draft.scene.landmarks.some(m => matches(m.id))) return {section: 'Отметки', path}
  for (const actor of draft.scene.actors) {
    if (matches(actor.id)) return {section: 'Участники', actor: actor.id, path}
    const stage = actor.stages.find(s => matches(s.id) || (error.code === 'simultaneous' && error.detail.split(', ').includes(s.id)))
    if (stage) return {section: 'Участники', actor: actor.id, path: matches(stage.id) && path !== stage.id ? path : stage.id + '.start'}
  }
  if (draft.relations?.some(r => matches(r.id)) || draft.eventFacts?.some(fact => matches(fact.id)) ||
    draft.workComparison?.facts.some(fact => matches(fact.id))) return {section: 'Равенства', path}
  if (draft.observations?.some(o => matches(o.id))) {
    if (error.code === 'outside') return {section: 'Сцена', path: 'duration'}
    if (error.code === 'medium') return {section: 'Сцена', path: 'environment'}
  }
  if (['extent','duration','current','initialStock','environment','unit','lesson.title','period','finiteWork'].includes(path)) return {section: 'Сцена', path}
}
