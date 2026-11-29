import { stockAnswerUnit } from '../domain/workRate'
import { workRuns, type Lesson, type WorkRun, type WorkComparisonFact } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { exact } from '../timeline/labels'
import { displayQuantityUnit, displayUnit } from '../domain/units'
import { statementSubjectName } from './statementNames'
import { tr } from '../i18n/messages'

export const workRunChoices = workRuns

export function workRunLabel(lesson: Lesson, run: WorkRun): string {
  if (run === 'together') return tr('Вместе', 'Together')
  const id = lesson.workComparison?.actorIds[run === 'first' ? 0 : 1]
  return lesson.scene.actors.find(actor => actor.id === id)?.name ?? (run === 'first'
    ? tr('Первый участник', 'First participant') : tr('Второй участник', 'Second participant'))
}

function actorMode(lesson: Lesson, run: WorkRun) {
  const pool = lesson.scene.environment === 'tank'
  if (run === 'together') return pool
    ? tr('открыты обе трубы', 'both pipes are open')
    : tr('они работают вместе', 'they work together')
  const id = lesson.workComparison?.actorIds[run === 'first' ? 0 : 1]
  const actor = lesson.scene.actors.find(actor => actor.id === id)
  const name = actor && !pool ? statementSubjectName(lesson, actor) : workRunLabel(lesson, run)
  return pool ? tr('открыта только «{{0}}»', 'only “{{0}}” is open', name)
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
  const worker = scene.actors.find(actor => actor.id === lesson.workComparison!.actorIds[1])
  const context = pool
    ? tr('Бассейн наполняют две трубы — «{{0}}» и «{{1}}». Расход воды в каждой трубе постоянен.',
      'Two pipes, “{{0}}” and “{{1}}”, fill a pool. Each pipe has a constant flow rate.', first, second)
    : tr('{{0}} и {{1}} выполняют одинаковые задания. Производительность каждого постоянна.',
      '{{0}} and {{1}} do identical jobs, each at a constant rate.', first,
      worker ? statementSubjectName(lesson, worker) : second)
  const initial = q(start).cmp(0) === 0
    ? pool ? tr('В начале каждого опыта бассейн пуст.', 'The pool starts empty each time.')
      : tr('В каждом случае работу начинают с нуля.', 'Each time they start from scratch.')
    : sentence(pool ? tr('В начале каждого опыта в бассейне {{0}} воды', 'The pool starts with {{0}} of water each time', amount(start, scene.unit))
      : tr('В начале каждого опыта уже готово {{0}}', 'Each trial begins with {{0}} already complete', amount(start, scene.unit)))
  const size = !pool && isWholeOrder(scene.unit, q(question.target), q(scene.extent)) ? ''
    : sentence(pool ? tr('Бассейн вмещает {{0}}', 'The pool holds {{0}}', amount(scene.extent, scene.unit))
      : tr('Объём каждого задания — {{0}}', 'Each job amounts to {{0}}', amount(scene.extent, scene.unit)))
  return [context, size, initial].filter(Boolean).join(' ')
}

/** Express exactly the same threshold for a measured run and for the question. */
function targetsFullAmount({question, scene}: Lesson): boolean {
  return question.kind === 'stockTarget' && typeof question.target === 'string' && typeof scene.extent === 'string' &&
    q(question.target).cmp(q(scene.extent)) === 0
}

function targetAction(lesson: Lesson): string {
  const {question, scene} = lesson
  if (question.kind !== 'stockTarget' || typeof question.target !== 'string' || typeof scene.extent !== 'string') return ''
  const full = targetsFullAmount(lesson)
  if (scene.environment === 'tank') return full ? tr('наполнить бассейн', 'fill the pool')
    : tr('довести объём воды в бассейне до {{0}}', 'bring the volume of water in the pool to {{0}}', amount(question.target, scene.unit))
  return full ? tr('закончить работу', 'finish the job')
    : tr('довести объём выполненной работы до {{0}}', 'bring the amount of completed work to {{0}}', amount(question.target, scene.unit))
}

export function comparisonFactText(lesson: Lesson, fact: WorkComparisonFact): string {
  const duration = amount(fact.value, fact.unit)
  if (fact.kind === 'completion') {
    if (lesson.scene.environment === 'work' && targetsFullAmount(lesson)) {
      const remaining = typeof lesson.scene.initialStock === 'string' && q(lesson.scene.initialStock).cmp(0) !== 0
      const work = remaining ? tr('оставшуюся работу', 'the remaining work') : tr('всю работу', 'the job')
      if (fact.run === 'together') return tr('Вместе они выполняют {{1}} за {{0}}.', 'Together they finish {{1}} in {{0}}.', duration, work)
      return tr('{{0}} выполняет {{2}} самостоятельно за {{1}}.', '{{0}} finishes {{2}} alone in {{1}}.',
        workRunLabel(lesson, fact.run), duration, work)
    }
    return tr('Чтобы {{1}}, требуется {{2}}, если {{0}}.', 'It takes {{2}} to {{1}} if {{0}}.',
      actorMode(lesson, fact.run), targetAction(lesson), duration)
  }
  if (q(fact.value).cmp(0) === 0) return tr('По отдельности им требуется одинаковое время. Разница — {{0}}.',
    'Both take the same time working separately. The difference is {{0}}.', duration)
  const longer = workRunLabel(lesson, fact.longer)
  const shorter = workRunLabel(lesson, fact.longer === 'first' ? 'second' : 'first')
  return lesson.scene.environment === 'tank'
    ? tr('Если открыть только «{{0}}», потребуется на {{1}} больше времени, чем с трубой «{{2}}».',
      'With only “{{0}}” open, it takes {{1}} longer than with only “{{2}}” open.', longer, duration, shorter)
    : tr('{{0}} выполняет ту же работу на {{1}} дольше, чем {{2}}.',
      '{{0}} takes {{1}} longer to do the same work than {{2}}.', longer, duration, shorter)
}

export function comparisonQuestionText(lesson: Lesson): string {
  const comparison = lesson.workComparison
  if (!comparison) return ''
  const unit = stockAnswerUnit(lesson) === 'h' ? tr('часов', 'hours') : tr('минут', 'minutes')
  if (lesson.scene.environment === 'work' && targetsFullAmount(lesson)) {
    if (comparison.questionRun === 'together') return tr('За сколько {{0}} они вместе закончат работу?', 'How many {{0}} will they need to finish the job together?', unit)
    const id = comparison.actorIds[comparison.questionRun === 'first' ? 0 : 1]
    const worker = lesson.scene.actors.find(actor => actor.id === id)
    const name = worker ? statementSubjectName(lesson, worker) : workRunLabel(lesson, comparison.questionRun)
    return tr('За сколько {{0}} {{1}} самостоятельно закончит работу?', 'How many {{0}} will {{1}} need to finish the job alone?', unit, name)
  }
  return tr('Сколько {{0}} потребуется, чтобы {{1}}, если {{2}}?', 'How many {{0}} will it take to {{1}} if {{2}}?',
    unit, targetAction(lesson), actorMode(lesson, comparison.questionRun))
}
