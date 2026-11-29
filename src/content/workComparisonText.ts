import { stockAnswerUnit } from '../domain/workRate'
import { workRuns, type Lesson, type WorkRun, type WorkComparisonFact } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { exact } from '../timeline/labels'
import { displayQuantityUnit, displayUnit } from '../domain/units'
import { tr } from '../i18n/messages'

export const workRunChoices = workRuns

export function workRunLabel(lesson: Lesson, run: WorkRun): string {
  if (run === 'together') return tr('Вместе', 'Together')
  const id = lesson.workComparison?.actorIds[run === 'first' ? 0 : 1]
  return lesson.scene.actors.find(actor => actor.id === id)?.name ?? (run === 'first'
    ? tr('Первый участник', 'First participant') : tr('Второй участник', 'Second participant'))
}

function actorMode(lesson: Lesson, run: WorkRun) {
  if (run === 'together') return lesson.scene.environment === 'tank'
    ? tr('открыты обе трубы', 'both pipes are open') : tr('работают оба мастера', 'both people work together')
  const name = workRunLabel(lesson, run)
  return lesson.scene.environment === 'tank'
    ? tr('открыта только труба «{{0}}»', 'only pipe “{{0}}” is open', name)
    : tr('работает только {{0}}', '{{0}} works alone', name)
}

function amount(value: string, unit: string) {
  const quantity = q(value)
  return exact(quantity) + (unit === '%' ? '' : ' ') + displayQuantityUnit(unit, quantity)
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
  const first = workRunLabel(lesson, 'first'), second = workRunLabel(lesson, 'second')
  const context = pool
    ? tr('Две трубы «{{0}}» и «{{1}}» наполняют один бассейн с постоянными расходами.',
      'Two pipes, “{{0}}” and “{{1}}”, fill the same pool at constant rates.', first, second)
    : tr('{{0}} и {{1}} выполняют одинаковые заказы. Производительность каждого мастера постоянна.',
      '{{0}} and {{1}} carry out identical jobs. Each person works at a constant rate.', first, second)
  const initial = q(start).cmp(0) === 0
    ? pool ? tr('В начале каждого опыта бассейн пуст.', 'The pool is empty at the start of each trial.')
      : tr('Каждый раз работу начинают с нуля.', 'In every trial, work begins from scratch.')
    : sentence(pool ? tr('В начале каждого опыта в бассейне {{0}}', 'The pool initially contains {{0}} in each trial', amount(start, scene.unit))
      : tr('К началу каждого опыта уже выполнено {{0}}', 'Each trial begins with {{0}} already complete', amount(start, scene.unit)))
  const target = pool ? sentence(tr('Время измеряют до достижения объёма {{0}}', 'Timing stops when the pool contains {{0}}', amount(question.target, scene.unit)))
    : isWholeOrder(scene.unit, q(question.target), q(scene.extent)) ? tr('Время измеряют до выполнения всего заказа.', 'Timing stops when the whole job is complete.')
    : sentence(tr('Время измеряют до выполнения {{0}}', 'Timing stops when the completed work reaches {{0}}', amount(question.target, scene.unit)))
  const total = q(scene.extent).cmp(q(question.target)) === 0 ? ''
    : sentence(pool ? tr('Вместимость бассейна — {{0}}', 'The pool holds {{0}}', amount(scene.extent, scene.unit))
      : tr('Размер заказа — {{0}}', 'The total for each job is {{0}}', amount(scene.extent, scene.unit)))
  return [context, total, initial, target].filter(Boolean).join(' ')
}

export function comparisonFactText(lesson: Lesson, fact: WorkComparisonFact): string {
  const duration = amount(fact.value, fact.unit)
  if (fact.kind === 'completion') {
    return tr('Когда {{0}}, до цели проходит {{1}}.', 'When {{0}}, it takes {{1}} to reach the target.', actorMode(lesson, fact.run), duration)
  }
  if (q(fact.value).cmp(0) === 0) return tr('Отдельные опыты длятся одинаково. Разница во времени — {{0}}.',
    'The two separate trials take the same time. The difference is {{0}}.', duration)
  return tr('Опыт «{{0}}» длится на {{1}} дольше, чем опыт «{{2}}».', 'The trial for “{{0}}” takes {{1}} longer than the trial for “{{2}}”.',
    workRunLabel(lesson, fact.longer), duration, workRunLabel(lesson, fact.longer === 'first' ? 'second' : 'first'))
}

export function comparisonQuestionText(lesson: Lesson): string {
  const comparison = lesson.workComparison
  if (!comparison) return ''
  const unit = stockAnswerUnit(lesson) === 'h' ? tr('часов', 'hours') : tr('минут', 'minutes')
  return tr('За сколько {{0}} будет достигнута цель, если {{1}}?', 'How many {{0}} will it take to reach the target if {{1}}?',
    unit, actorMode(lesson, comparison.questionRun))
}
