import { stockAnswerUnit } from '../domain/workRate'
import { workRuns, type Lesson, type WorkRun, type WorkComparisonFact } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { exact } from '../timeline/labels'
import { displayUnit } from '../domain/units'

export const workRunChoices = workRuns

export function workRunLabel(lesson: Lesson, run: WorkRun): string {
  if (run === 'together') return 'Вместе'
  const id = lesson.workComparison?.actorIds[run === 'first' ? 0 : 1]
  return lesson.scene.actors.find(actor => actor.id === id)?.name ?? (run === 'first' ? 'Первый участник' : 'Второй участник')
}

function actorMode(lesson: Lesson, run: WorkRun) {
  if (run === 'together') return lesson.scene.environment === 'tank' ? 'открыты обе трубы' : 'работают оба мастера'
  const name = workRunLabel(lesson, run)
  return lesson.scene.environment === 'tank' ? 'открыта только труба «' + name + '»' : 'работает только ' + name
}

function amount(value: string, unit: string) {
  return exact(q(value)) + (unit === '%' ? '' : ' ') + displayUnit(unit)
}

function sentence(text: string): string {
  return text.endsWith('.') ? text : text + '.'
}

export function isWholeOrder(unit: string, target?: Rational, extent?: Rational): boolean {
  return displayUnit(unit, 'en') === 'job' && target?.cmp(1) === 0 && extent?.cmp(1) === 0
}

export function comparisonSetupText(lesson: Lesson): string {
  const {scene, question} = lesson
  if (!lesson.workComparison || typeof scene.extent !== 'string' || question.kind !== 'stockTarget' || typeof question.target !== 'string') return ''
  const start = typeof scene.initialStock === 'string' ? scene.initialStock : '0'
  const pool = scene.environment === 'tank'
  const names = '«' + workRunLabel(lesson, 'first') + '» и «' + workRunLabel(lesson, 'second') + '»'
  const context = pool ? 'Две трубы ' + names + ' наполняют один бассейн с постоянными расходами.'
    : workRunLabel(lesson, 'first') + ' и ' + workRunLabel(lesson, 'second') + ' выполняют одинаковые заказы. Производительность каждого мастера постоянна.'
  const initial = q(start).cmp(0) === 0 ? pool ? 'В начале каждого опыта бассейн пуст.' : 'Каждый раз работу начинают с нуля.'
    : sentence((pool ? 'В начале каждого опыта в бассейне ' : 'К началу каждого опыта уже выполнено ') + amount(start, scene.unit))
  const target = pool ? sentence('Время измеряют до достижения объёма ' + amount(question.target, scene.unit))
    : isWholeOrder(scene.unit, q(question.target), q(scene.extent)) ? 'Время измеряют до выполнения всего заказа.'
    : sentence('Время измеряют до выполнения ' + amount(question.target, scene.unit))
  const total = q(scene.extent).cmp(q(question.target)) === 0 ? ''
    : sentence((pool ? 'Вместимость бассейна — ' : 'Размер заказа — ') + amount(scene.extent, scene.unit))
  return [context, total, initial, target].filter(Boolean).join(' ')
}

export function comparisonFactText(lesson: Lesson, fact: WorkComparisonFact): string {
  const duration = amount(fact.value, fact.unit)
  if (fact.kind === 'completion') {
    return 'Когда ' + actorMode(lesson, fact.run) + ', до цели проходит ' + duration + '.'
  }
  if (q(fact.value).cmp(0) === 0) return 'Отдельные опыты длятся одинаково. Разница во времени — ' + duration + '.'
  return 'Опыт «' + workRunLabel(lesson, fact.longer) + '» длится на ' + duration + ' дольше, чем опыт «'
    + workRunLabel(lesson, fact.longer === 'first' ? 'second' : 'first') + '».'
}

export function comparisonQuestionText(lesson: Lesson): string {
  const comparison = lesson.workComparison
  if (!comparison) return ''
  return 'За сколько ' + (stockAnswerUnit(lesson) === 'h' ? 'часов' : 'минут') + ' будет достигнута цель, если '
    + actorMode(lesson, comparison.questionRun) + '?'
}
