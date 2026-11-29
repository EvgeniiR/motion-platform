import { isCyclic, parameterIds, type Lesson, type Parameter, type Scalar } from '../domain/model'
import { workerForOrderRate } from '../domain/workRate'
import { DomainError } from '../domain/errors'

export const sections = ['Сцена', 'Участники', 'Отметки', 'Величины', 'Равенства', 'Вопрос'] as const
export type Section = typeof sections[number]
export interface Destination {
  section: Section
  path?: string
  actor?: string
  parameter?: string
}
interface Use extends Destination { label: string; direct?: boolean }

export function extentName(scene: Lesson['scene']) {
  switch (scene.environment) {
    case 'ring': return 'Длина полного круга'
    case 'clock': return 'Полный оборот'
    case 'work': return 'Объём заказа'
    case 'tank': return 'Вместимость бассейна'
    default: return 'Длина маршрута'
  }
}

const rateLabel: Record<Lesson['scene']['environment'], string> = {
  road:'скорость', rail:'скорость', river:'скорость относительно воды', lake:'скорость относительно воды',
  ring:'скорость на трассе', clock:'скорость вращения', work:'темп работы', tank:'расход',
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
  add(scene.current, 'Сцена', 'current', 'Скорость течения')
  add(scene.initialStock, 'Сцена', 'initialStock', 'Исходное количество')
  for (const mark of scene.landmarks) add(mark.at, 'Отметки', mark.id + '.at', 'Отметка «' + mark.label + '» · координата')
  for (const actor of scene.actors) {
    function field(value: Scalar | undefined, path: string, label: string) {
      add(value, 'Участники', path, actor.name + ' · ' + label, actor.id)
    }
    field(actor.initial, actor.id + '.initial', 'начальное положение')
    field(actor.length, actor.id + '.length', 'длина')
    actor.stages.forEach(({id, rate, start}, i) => {
      const stage = actor.stages.length > 1 ? 'этап ' + (i + 1) + ' · ' : ''
      field(rate, id + '.rate', stage + rateLabel[scene.environment])
      if (start.kind === 'time') field(start.minutes, id + '.minutes', stage + 'время начала')
      if (start.kind === 'afterPrevious') field(start.minutes, id + '.minutes', stage + 'длительность предыдущего этапа')
      if (start.kind === 'distance') field(start.distance, id + '.distance', stage + 'путь')
    })
  }
  lesson.relations?.forEach((relation, i) => {
    const label = 'Равенство ' + (i + 1) + ' · '
    add(relation.left, 'Равенства', relation.id + '.left', label + 'левая часть')
    add(relation.right, 'Равенства', relation.id + '.right', label + 'правая часть')
  })
  lesson.eventFacts?.forEach((fact, index) => {
    const label = 'Данное о событии ' + (index + 1) + ' · '
    if (fact.kind === 'elapsed') add(fact.minutes, 'Равенства', fact.id + '.minutes', label + 'время')
    else add(fact.distance, 'Равенства', fact.id + '.distance', label + 'путь')
  })
  if (question.kind === 'parameter' && question.paramId === id)
    uses.push({section: 'Вопрос', path: 'question.paramId', label: 'Искомая величина'})
  if (question.kind === 'averageSpeed') {
    add(question.fromMinutes, 'Вопрос', 'question.fromMinutes', 'Вопрос · начало промежутка')
    if ('toMinutes' in question) add(question.toMinutes, 'Вопрос', 'question.toMinutes', 'Вопрос · конец промежутка')
  }
  if ('minutes' in question) add(question.minutes, 'Вопрос', 'question.minutes', 'Вопрос · момент времени')
  if (question.kind === 'stockTarget') add(question.target, 'Вопрос', 'question.target', 'Вопрос · целевое количество')
  if ('afterMinutes' in question)
    add(question.afterMinutes, 'Вопрос', 'question.afterMinutes', 'Вопрос · начало отсчёта')
  if (question.kind === 'firstCoincidence')
    add(question.separation, 'Вопрос', 'question.separation', isCyclic(scene.environment) ? 'Вопрос · расстояние по дуге' : 'Вопрос · расстояние между участниками')
  return uses
}

export function quantityCardLabel(lesson: Lesson, parameter: Parameter): string {
  const {label} = parameter
  if (parameter.given || !/^\p{L}[₀-₉0-9]*$/u.test(label.trim())) return label
  if (parameter.role === 'duration' && lesson.scene.environment === 'work') {
    const order = lesson.scene.extent
    const worker = workerForOrderRate(lesson.scene, order, {op:'div', left:order, right:{param:parameter.id}})
    if (worker) return label + ' — ' + worker.name + ' · время на весь заказ'
  }
  const use = parameterUses(lesson, parameter.id).find(entry =>
    entry.direct && (entry.section === 'Сцена' || entry.section === 'Участники' || entry.section === 'Отметки'))
  const meaning = use?.label ?? (parameter.role === 'duration' ? 'длительность' : undefined)
  return meaning ? label + ' — ' + meaning : label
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
  if (['extent','duration','current','initialStock','environment','unit','lesson.title','period'].includes(path)) return {section: 'Сцена', path}
}
