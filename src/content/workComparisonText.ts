import { statementWording, usesCurrentStatementWording, usesPreviousStatementWording } from './statementWording'
import { formatWorkTime, stockAnswerUnit } from '../domain/workRate'
import { durationQuestionUnit } from './durationQuestionUnit'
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

/** Numbered pipe labels are roles. Named pipes keep their original spelling in quotation marks. */
function pipeLabel(name: string, start = false): string {
  if (name === tr('Первая труба', 'Pipe 1')) return start ? tr('Первая труба', 'The first pipe') : tr('первая труба', 'the first pipe')
  if (name === tr('Вторая труба', 'Pipe 2')) return start ? tr('Вторая труба', 'The second pipe') : tr('вторая труба', 'the second pipe')
  return tr(start ? 'Труба «{{0}}»' : 'труба «{{0}}»', start ? 'The “{{0}}” pipe' : 'the “{{0}}” pipe', name)
}

function waterContainer(lesson: Lesson): string {
  const first = workRunLabel(lesson,'first')
  const second = workRunLabel(lesson,'second')
  return first === tr('Первая труба','Pipe 1') && second === tr('Вторая труба','Pipe 2')
    ? tr('резервуар','reservoir') : tr('бассейн','pool')
}

function actorMode(lesson: Lesson, run: WorkRun) {
  const pool = lesson.scene.environment === 'tank'
  if (run === 'together') return pool
    ? tr('открыты обе трубы', 'both pipes are open')
    : tr(...statementWording(['работают оба мастера', 'both people work together'], ['они работают вместе', 'they work together']))
  const id = lesson.workComparison?.actorIds[run === 'first' ? 0 : 1]
  const actor = lesson.scene.actors.find(actor => actor.id === id)
  const name = actor && !pool && !usesPreviousStatementWording() ? statementSubjectName(lesson, actor) : workRunLabel(lesson, run)
  return pool ? tr(...statementWording(
    ['открыта только труба «{{0}}»', 'only pipe “{{0}}” is open'],
    ['открыта только «{{0}}»', 'only “{{0}}” is open'],
  ), name)
    : tr('работает только {{0}}', '{{0}} works alone', name)
}

function comparisonSubject(lesson: Lesson, run: 'first' | 'second', sentenceStart = false): string {
  const id = lesson.workComparison?.actorIds[run === 'first' ? 0 : 1]
  const actor = lesson.scene.actors.find(row => row.id === id)
  if (!actor) return workRunLabel(lesson, run)
  const name = statementSubjectName(lesson, actor)
  return sentenceStart && name !== actor.name ? name[0].toUpperCase() + name.slice(1) : name
}

export function comparisonSoloSubject(lesson:Lesson, run:'first'|'second', start=false):string {
  return lesson.scene.environment === 'tank' ? pipeLabel(workRunLabel(lesson,run),start) : comparisonSubject(lesson,run,start)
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
  const previous = usesPreviousStatementWording()
  if (!previous && pool) {
    const vessel = waterContainer(lesson)
    const full = q(start).cmp(0) === 0
    const setup = full
      ? tr('Пустой {{0}} вмещает {{1}} воды. Его наполняют две трубы, каждая с постоянным расходом.', 'An empty {{0}} holds {{1}} of water. Two pipes fill it, each at a constant flow rate.',vessel, amount(scene.extent,scene.unit))
      : tr('Две трубы с постоянным расходом наполняют {{0}} вместимостью {{1}}. Каждый раз вначале в нём {{2}} воды.', 'Two pipes fill a {{0}} with a capacity of {{1}}, each at a constant flow rate. It starts with {{2}} of water each time.',vessel, amount(scene.extent,scene.unit),amount(start,scene.unit))
    return setup
  }
  if (!previous && !pool && displayUnit(scene.unit,'en') === 'item') {
    const initial = q(start).cmp(0) === 0 ? '' : ' ' + sentence(tr('К началу работы уже готово {{0}}',
      '{{0}} are already finished when timing begins',amount(start,scene.unit)))
    return sentence(tr('{{0}} и {{1}} изготавливают одинаковые изделия, каждый с постоянной производительностью. Размер партии — {{2}}',
      '{{0}} and {{1}} make identical items, each at a constant rate. A batch contains {{2}}',
      first,second,amount(scene.extent,scene.unit))) + initial
  }
  if (usesCurrentStatementWording() && !pool && isWholeOrder(scene.unit,q(question.target),q(scene.extent))) {
    const namedRoles = /^(Первая|Первый|First) /u.test(first) && /^(Вторая|Второй|Second) /u.test(second)
    const sameRate = namedRoles ? tr('При совместной работе их производительности не меняются.', 'Each works at the same rate alone and together.')
      : tr('{{0}} и {{1}} работают с той же производительностью, что и по отдельности.', '{{0}} and {{1}} each work at the same rate together as when working alone.',first,second)
    return q(start).cmp(0) === 0 ? sameRate : sentence(tr('Перед началом работы уже выполнено {{0}}', 'The amount already completed is {{0}}', amount(start,scene.unit))) + ' ' + sameRate
  }
  const context = pool
    ? tr(...statementWording(
      ['Две трубы «{{0}}» и «{{1}}» наполняют один бассейн с постоянными расходами.', 'Two pipes, “{{0}}” and “{{1}}”, fill the same pool at constant rates.'],
      ['Бассейн наполняют две трубы — «{{0}}» и «{{1}}». Расход воды в каждой трубе постоянен.', 'Two pipes, “{{0}}” and “{{1}}”, fill a pool. Each pipe has a constant flow rate.'],
    ), first, second)
    : tr(...statementWording(['{{0}} и {{1}} выполняют одинаковые заказы. Производительность каждого мастера постоянна.', '{{0}} and {{1}} carry out identical jobs. Each person works at a constant rate.'], ['{{0}} и {{1}} выполняют одинаковые задания. Их производительности постоянны.', '{{0}} and {{1}} do identical jobs, each at a constant rate.']), previous ? first : comparisonSubject(lesson, 'first', true),
      previous ? second : comparisonSubject(lesson, 'second'))
  const initial = q(start).cmp(0) === 0
    ? pool ? tr(...statementWording(['В начале каждого опыта бассейн пуст.', 'The pool is empty at the start of each trial.'], ['В начале каждого опыта бассейн пуст.', 'The pool starts empty each time.']))
      : tr(...statementWording(['Каждый раз работу начинают с нуля.', 'In every trial, work begins from scratch.'], ['В каждом случае работу начинают с нуля.', 'Each time they start from scratch.']))
    : sentence(pool ? tr(...statementWording(['В начале каждого опыта в бассейне {{0}}', 'The pool initially contains {{0}} in each trial'], ['В начале каждого опыта в бассейне {{0}} воды', 'The pool starts with {{0}} of water each time']), amount(start, scene.unit))
      : tr(...statementWording(['К началу каждого опыта уже выполнено {{0}}', 'Each trial begins with {{0}} already complete'], ['В начале каждого опыта уже готово {{0}}', 'Each trial begins with {{0}} already complete']), amount(start, scene.unit)))
  const target = q(question.target), extent = q(scene.extent)
  const wholeOrder = isWholeOrder(scene.unit, target, extent)
  const hideSize = previous ? target.cmp(extent) === 0 : !pool && wholeOrder
  const size = hideSize ? ''
    : sentence(pool ? tr(...statementWording(['Вместимость бассейна — {{0}}', 'The pool holds {{0}}'], ['Бассейн вмещает {{0}}', 'The pool holds {{0}}']), amount(scene.extent, scene.unit))
      : tr(...statementWording(['Размер заказа — {{0}}', 'The total for each job is {{0}}'], ['Объём каждого задания — {{0}}', 'Each job amounts to {{0}}']), amount(scene.extent, scene.unit)))
  const threshold = !previous ? '' : pool
    ? sentence(tr('Время измеряют до достижения объёма {{0}}', 'Timing stops when the pool contains {{0}}', amount(question.target, scene.unit)))
    : wholeOrder ? tr('Время измеряют до выполнения всего заказа.', 'Timing stops when the whole job is complete.')
      : sentence(tr('Время измеряют до выполнения {{0}}', 'Timing stops when the completed work reaches {{0}}', amount(question.target, scene.unit)))
  return [context, size, initial, threshold].filter(Boolean).join(' ')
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
  if (scene.environment === 'tank') return full ? tr('наполнить {{0}}', 'fill the {{0}}', waterContainer(lesson))
    : tr('довести объём воды до {{0}}', 'bring the volume of water to {{0}}', amount(question.target, scene.unit))
  return full ? tr('закончить работу', 'finish the job')
    : tr('довести объём выполненной работы до {{0}}', 'bring the amount of completed work to {{0}}', amount(question.target, scene.unit))
}

export function comparisonFactText(lesson: Lesson, fact: WorkComparisonFact): string {
  const value = q(fact.value)
  const duration = formatWorkTime(value, fact.unit, exact(value))
  if (fact.kind === 'completion') {
    if (usesPreviousStatementWording()) {
      return tr('Когда {{0}}, до цели проходит {{1}}.', 'When {{0}}, it takes {{1}} to reach the target.',
        actorMode(lesson, fact.run), duration)
    }
    if (lesson.scene.environment === 'tank' && targetsFullAmount(lesson)) {
      if (fact.run === 'together') return tr('Когда открыты обе трубы, {{1}} наполняется за {{0}}.', 'With both pipes open, the {{1}} fills in {{0}}.', duration,waterContainer(lesson))
      return tr('{{0}} наполняет {{2}} за {{1}}.', '{{0}} fills the {{2}} in {{1}}.', pipeLabel(workRunLabel(lesson,fact.run),true),duration,waterContainer(lesson))
    }
    if (lesson.scene.environment === 'work' && targetsFullAmount(lesson)) {
      const remaining = typeof lesson.scene.initialStock === 'string' && q(lesson.scene.initialStock).cmp(0) !== 0
      const work = remaining ? tr('оставшуюся работу', 'the remaining work') : tr('всю работу', 'the job')
      if (fact.run === 'together') return tr('Вместе они выполняют {{1}} за {{0}}.', 'Together they finish {{1}} in {{0}}.', duration, work)
      return tr('{{0}} выполняет {{2}} самостоятельно за {{1}}.', '{{0}} finishes {{2}} alone in {{1}}.',
        comparisonSubject(lesson, fact.run, true), duration, work)
    }
    return tr('Чтобы {{1}}, требуется {{2}}, если {{0}}.', 'It takes {{2}} to {{1}} if {{0}}.',
      actorMode(lesson, fact.run), targetAction(lesson), duration)
  }
  if (q(fact.value).cmp(0) === 0) return tr(...statementWording(
    ['Отдельные опыты длятся одинаково. Разница во времени — {{0}}.', 'The two separate trials take the same time. The difference is {{0}}.'],
    ['По отдельности им требуется одинаковое время. Разница — {{0}}.', 'Both take the same time working separately. The difference is {{0}}.'],
  ), duration)
  const longer = workRunLabel(lesson, fact.longer)
  const shorter = workRunLabel(lesson, fact.longer === 'first' ? 'second' : 'first')
  if (usesPreviousStatementWording()) {
    return tr('Опыт «{{0}}» длится на {{1}} дольше, чем опыт «{{2}}».', 'The trial for “{{0}}” takes {{1}} longer than the trial for “{{2}}”.',
      longer, duration, shorter)
  }
  if (usesCurrentStatementWording() && lesson.scene.environment === 'tank') {
    const action = targetsFullAmount(lesson) ? tr('наполняет {{0}}', 'fill the {{0}}', waterContainer(lesson)) : tr('подаёт нужный объём воды', 'supply the required volume')
    return tr('{{0}} {{1}} на {{2}} дольше, чем {{3}}.', '{{0}} takes {{2}} longer to {{1}} than {{3}}.',
      pipeLabel(longer,true),action,duration,pipeLabel(shorter))
  }
  return lesson.scene.environment === 'tank'
    ? tr('{{0}} наполняет тот же объём на {{1}} дольше, чем {{2}}.',
      '{{0}} takes {{1}} longer to supply the same volume as {{2}}.', pipeLabel(longer,true), duration, pipeLabel(shorter))
    : tr('{{0}} выполняет ту же работу на {{1}} дольше, чем {{2}}.',
      '{{0}} takes {{1}} longer than {{2}} to do the same work.',
      comparisonSubject(lesson, fact.longer, true), duration, comparisonSubject(lesson, fact.longer === 'first' ? 'second' : 'first'))
}

export function comparisonQuestionText(lesson: Lesson): string {
  const comparison = lesson.workComparison
  if (!comparison) return ''
  const unit = durationQuestionUnit(stockAnswerUnit(lesson))
  if (usesPreviousStatementWording()) {
    return tr('За сколько {{0}} будет достигнута цель, если {{1}}?', 'How many {{0}} will it take to reach the target if {{1}}?',
      unit, actorMode(lesson, comparison.questionRun))
  }
  if (lesson.scene.environment === 'tank' && targetsFullAmount(lesson)) {
    return comparison.questionRun === 'together'
      ? tr('За сколько {{0}} обе трубы вместе наполнят {{1}}?', 'How many {{0}} will both pipes take to fill the {{1}} together?',unit,waterContainer(lesson))
      : tr('За сколько {{0}} наполнится {{2}}, если открыта только {{1}}?', 'How many {{0}} will {{1}} take to fill the {{2}} on its own?',unit, pipeLabel(workRunLabel(lesson,comparison.questionRun)),waterContainer(lesson))
  }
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
