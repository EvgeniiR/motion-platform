import { isWholeOrder } from '../content/workComparisonText'
import { actorProseName } from '../content/actorProseName'
import { tr } from '../i18n/messages'
import { minutesPerPeriod, type Actor, type Lesson, type Scene, type SoloRun, type WorkComparisonFact, type WorkRun } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { displayQuantityUnit, displayUnit, resolveQuantity, sceneUnits } from '../domain/units'
import { validateLesson } from '../domain/validation'
import { Contradiction, format, project, sentence, type Solution, type Step, Unproved } from './facts'
import { stockAnswerUnit } from '../domain/workRate'
import { divisionText, rateUnitInProse } from './notation'
import { polynomialRoots } from './polynomial'

type RunValues = Partial<Record<WorkRun, Rational>>
const solos = ['first', 'second'] as const
const other = (solo: SoloRun): SoloRun => solo === 'first' ? 'second' : 'first'

function minutes(fact: WorkComparisonFact) {
  return resolveQuantity({param: fact.id}, [{...fact, label: '', given: true}], 'min')
}

function actors(lesson: Lesson): Record<SoloRun, Actor> {
  const [first, second] = lesson.workComparison!.actorIds.map(id => lesson.scene.actors.find(actor => actor.id === id)!)
  return {first, second}
}

export interface ComparisonAnalysis {
  /** Each time is elapsed minutes from the beginning of that independent run. */
  durations: RunValues
  /** Contributions are in the scene quantity per scene period. */
  rates: RunValues
  steps: Step[]
  limitation?: Unproved
}

/** All three experiments complete the same remaining amount, with r₁+r₂=r₁₂.
 * Any two completion times fix both rates. A directed solo-time difference
 * removes a second unknown, possibly through a quadratic with one positive root.
 */
export function analyzeWorkComparison(lesson: Lesson): ComparisonAnalysis {
  validateLesson(lesson)
  if (!lesson.workComparison || lesson.question.kind !== 'stockTarget') throw new Unproved(tr('Выберите опыты для сравнения.', 'Choose trials to compare.'))
  const {facts} = lesson.workComparison
  const {scene} = lesson
  const tank = scene.environment === 'tank'
  const start = resolveQuantity(scene.initialStock ?? '0', [], scene.unit)
  const target = resolveQuantity(lesson.question.target, [], scene.unit)
  const amount = target.sub(start)
  const wholeJob = !tank && start.cmp(0) === 0 && isWholeOrder(scene.unit, target, resolveQuantity(scene.extent, [], scene.unit))
  if (amount.cmp(0) <= 0) throw new Contradiction(tr('Для опыта с положительной производительностью цель должна быть выше начального количества.', 'A positive work rate requires a target greater than the initial amount.'))
  if (scene.environment === 'tank' && target.cmp(resolveQuantity(scene.extent, [], scene.unit)) > 0)
    throw new Contradiction(tr('Целевой объём превышает вместимость бассейна.', 'The target volume exceeds the capacity of the pool.'))

  const participants = actors(lesson)
  const names = {first: participants.first.name, second: participants.second.name, together: tr('Вместе', 'Together')}
  const period = q(minutesPerPeriod(scene.period))
  const timeUnit = displayUnit(scene.period === 'hour' ? 'h' : 'min')
  const rateUnit = sceneUnits(scene).rate
  const durations: RunValues = {}
  const rates: RunValues = {}
  const steps: Step[] = []
  let difference: Rational | undefined // t₂ − t₁, in minutes.
  let limitation: Unproved | undefined
  const rate = (t: Rational) => amount.div(t.div(period))
  function setTime(run: WorkRun, time: Rational) {
    if (time.cmp(0) <= 0) throw new Contradiction(tr('Время выполнения в каждом опыте должно быть положительным.', 'Each trial must have a positive completion time.'))
    if (durations[run] && durations[run].cmp(time) !== 0)
      throw new Contradiction(tr('Указанные времена не согласуются в опыте «{{0}}».', 'The given completion times disagree for the trial “{{0}}”.', names[run]))
    durations[run] = time
    rates[run] = rate(time)
  }

  for (const fact of facts) {
    const time = minutes(fact)
    if (fact.kind === 'completion') {
      setTime(fact.run, time)
      const elapsed = time.div(period)
      const conversion = fact.unit === (scene.period === 'hour' ? 'h' : 'min') ? '' :
        format(q(fact.value)) + ' ' + displayUnit(fact.unit) + ' = ' + format(elapsed) + ' ' + timeUnit + '. '
      const quantity = format(amount) + ' ' + displayQuantityUnit(scene.unit, amount)
      const measurement = tank ? tr('За {{0}} {{1}} в ёмкость поступило {{2}}', 'In {{0}} {{1}}, the tank received {{2}}', format(elapsed), timeUnit, quantity)
        : wholeJob ? tr('За {{0}} {{1}} выполнена вся работа. Примем её объём за 1', 'The whole job takes {{0}} {{1}}. Count the job as one unit of work', format(elapsed), timeUnit)
          : tr('За {{0}} {{1}} выполнено {{2}}', 'Work completed in {{0}} {{1}} totals {{2}}', format(elapsed), timeUnit, quantity)
      const calculation = divisionText(amount, elapsed) + ' = ' + format(rates[fact.run]!) + ' ' + rateUnitInProse(rateUnit, rates[fact.run]!)
      steps.push({title: tank ? tr('Расход воды · {{0}}', 'Flow rate · {{0}}', names[fact.run]) : tr('Производительность · {{0}}', 'Work rate · {{0}}', names[fact.run]),
        body: conversion + sentence(measurement) + ' ' + sentence(tank ? tr('Расход воды равен {{0}}', 'The flow rate is {{0}}', calculation)
          : tr('Производительность равна {{0}}', 'The work rate is {{0}}', calculation)),
        moment: {minutes: time.toString(), workRun: fact.run, caption: tank ? tr('Набран заданный объём · {{0}}', 'Required volume reached · {{0}}', names[fact.run])
          : tr('Работа выполнена · {{0}}', 'Work completed · {{0}}', names[fact.run])}})
    } else {
      if (time.cmp(0) < 0) throw new Contradiction(tr('Разность для более долгого опыта должна быть неотрицательной.', 'The extra time taken by the longer trial must be nonnegative.'))
      const signed = fact.longer === 'second' ? time : time.mul(-1)
      if (difference && signed.cmp(difference) !== 0) throw new Contradiction(tr('Указаны разные разности времени для одних и тех же опытов.', 'The givens specify different time differences for the same two trials.'))
      difference = signed
    }
  }

  if (difference !== undefined) {
    const longer = difference.cmp(0) < 0 ? 'first' : 'second'
    const shorter = other(longer)
    const gap = difference.abs()
    const shortTime = durations[shorter], longTime = durations[longer]
    if (shortTime || longTime) {
      const known = shortTime ?? longTime!
      const unknown = shortTime ? longer : shorter
      const inferred = shortTime ? known.add(gap) : known.sub(gap)
      setTime(unknown, inferred)
      steps.push({title: tr('Сравниваем время отдельных опытов', 'Compare the individual completion times'), body: names[unknown] + ': ' + format(known) +
        (shortTime ? ' + ' : ' − ') + format(gap) + ' = ' + format(inferred) + ' ' + displayUnit('min') + '.'})
    } else if (durations.together) {
      const joint = durations.together
      const t = {param: 't'}
      const slow = {op: 'add' as const, left: t, right: gap.toString()}
      const equation = {op: 'add' as const,
        left: {op: 'div' as const, left: '1', right: t},
        right: {op: 'div' as const, left: '1', right: slow}}
      const fraction = tank ? tr('Вместе трубы за минуту подают 1/{{0}} нужного объёма воды.', 'Together the pipes supply 1/{{0}} of the required volume each minute.', format(joint))
        : tr('Вместе за минуту выполняют 1/{{0}} всей работы.', 'Together they complete 1/{{0}} of the work each minute.', format(joint))
      steps.push({title: tank ? tr('Доля объёма, поступающая за минуту', 'Fraction of the volume supplied per minute') : tr('Доля работы за минуту', 'Fraction of the work completed per minute'),
        body: tr('Обозначим через t время опыта «{{0}}» в минутах. Тогда опыт «{{2}}» длится t + {{1}} мин. Оба времени положительны. ', 'Let t be the time in minutes for “{{0}}” alone. Then “{{2}}” alone takes t + {{1}} min. Both times are positive. ', names[shorter], format(gap), names[longer])
          + fraction + tr(' Поэтому 1/t + 1/(t + {{0}}) = 1/{{1}}.', ' Thus 1/t + 1/(t + {{0}}) = 1/{{1}}.', format(gap), format(joint))})
      try {
        const problem = {...project(lesson), parameters: [{id: 't', label: 't', unit: 'min'}]}
        const roots = polynomialRoots(problem, equation, q(1).div(joint).toString())!
        steps.push({title: tr('Решаем уравнение', 'Solve the equation'), body: roots.explanation})
        for (const root of roots.roots) {
          if (root.cmp(0) <= 0) {
            steps.push({title: tr('Проверяем допустимость корня', 'Check whether the root is admissible'), body: tr('{{0}} мин не подходит, так как время должно быть положительным.', 'Reject {{0}} min because the time must be positive.', format(root))})
          } else {
            setTime(shorter, root)
            setTime(longer, root.add(gap))
            steps.push({title: tr('Время работы по отдельности', 'Individual completion times'), body: tr('{{0}} — {{1}} мин, {{2}} — {{3}} мин.', '{{0}} takes {{1}} min and {{2}} takes {{3}} min.', actorProseName(participants[shorter], 'start'), format(root), actorProseName(participants[longer]), format(root.add(gap)))})
          }
        }
      } catch (error) {
        // A rational joint time still fixes the joint curve if solo times are irrational.
        if (!(error instanceof Unproved)) throw error
        limitation = error
      }
    }
  }

  if (rates.first && rates.second) {
    const joint = rates.first.add(rates.second)
    setTime('together', amount.div(joint).mul(period))
    steps.push({title: tank ? tr('Складываем расходы воды', 'Add the flow rates') : tr('Складываем производительности', 'Add the individual work rates'), body: format(rates.first) + ' + ' + format(rates.second) +
      ' = ' + format(joint) + ' ' + rateUnitInProse(rateUnit, joint) + '.'})
  } else if (rates.together && (rates.first || rates.second)) {
    const known = rates.first ? 'first' : 'second'
    const missing = other(known)
    const single = rates.together.sub(rates[known]!)
    if (single.cmp(0) <= 0) throw new Contradiction((tank ? tr('Когда вода поступает из обеих труб, нужный объём набирается быстрее, чем при работе одной трубы.', 'With both pipes supplying water, the required volume must be reached sooner than with either pipe alone.')
      : tr('Если производительность каждого положительна, вместе они справятся быстрее, чем по отдельности.', 'With two positive work rates, the pair must finish sooner than either person working alone.')))
    steps.push({title: tank ? tr('Расход воды через одну трубу', 'Flow rate through one pipe') : tr('Производительность одного участника', 'Individual work rate'), body: names[missing] + ': ' + format(rates.together) + ' − ' +
      format(rates[known]!) + ' = ' + format(single) + ' ' + rateUnitInProse(rateUnit, single) + '.'})
    setTime(missing, amount.div(single).mul(period))
  }
  return {durations, rates, steps, limitation}
}

export function solveWorkComparison(lesson: Lesson): Solution {
  const {durations, rates, steps, limitation} = analyzeWorkComparison(lesson)
  const run = lesson.workComparison!.questionRun
  const time = durations[run]
  const tank = lesson.scene.environment === 'tank'
  if (!time) {
    if (limitation) throw limitation
    return {status: 'underdetermined', answer: tr('По указанным данным время опыта неоднозначно.', 'The givens allow more than one completion time for this trial.'),
      steps: [...steps, {title: tr('Каких данных не хватает', 'What is still unknown'), body: tank
        ? tr('Условию отвечают разные расходы воды через трубы. При них время наполнения различается.', 'Different flow rates satisfy the givens and give different filling times.')
        : tr('Условию отвечают разные производительности. При них время выполнения работы различается.', 'Different work rates satisfy the givens and give different completion times.')}]}
  }
  const period = minutesPerPeriod(lesson.scene.period)
  const inSceneUnits = format(time.div(period)) + ' ' + displayUnit(period === 60 ? 'h' : 'min')
  const answerUnit = stockAnswerUnit(lesson)
  const answer = format(answerUnit === 'h' ? time.div(60) : time) + ' ' + displayUnit(answerUnit)
  const moment = {minutes: time.toString(), workRun: run, caption: tank ? tr('Набран заданный объём', 'The tank reaches the given volume') : tr('Работа выполнена в заданном объёме', 'The given amount of work is complete')}
  const amount = rates[run]!.mul(time.div(period))
  return {status: 'solved', answerKey:time.toString(), answer, moment, steps: [...steps, {
    title: tank ? tr('Время наполнения', 'Filling time') : tr('Время выполнения работы', 'Time to complete the work'), body: divisionText(amount, rates[run]!) + ' = ' + inSceneUnits + (answer === inSceneUnits ? '' : ' = ' + answer) + '.', moment,
  }]}
}

export type ComparisonWindow = 'stated' | 'completion'

/** Give each run a fresh local clock and stop at the first completion. Retain
 * only proved contributions: a known sum may be drawn without a known split.
 */
export function comparisonScene(lesson: Lesson, run: WorkRun, analysis: ComparisonAnalysis, window: ComparisonWindow): Scene | undefined {
  const {durations, rates} = analysis
  const completion = durations[run]
  if (!completion) return
  const hasStatedEnd = lesson.workComparison!.facts.some(fact => fact.kind === 'completion' && fact.run === run)
  const duration = window === 'stated' && !hasStatedEnd ? lesson.scene.duration : completion.toString()
  const stopAt = completion.cmp(duration) < 0 ? completion.toString() : undefined
  const participants = actors(lesson)
  function contributor(actor: Actor, value: Rational): Actor {
    const stages: Actor['stages'] = [{id: 'comparison-rate-' + actor.id, rate: value.toString(), start: {kind: 'time', minutes: '0'}}]
    if (stopAt) {
      stages.push({id:'comparison-end-' + actor.id, rate:'0', start:{kind:'time', minutes:stopAt}})
    }
    return {...actor, stages}
  }
  let active: Actor[]
  if (run === 'together' && !rates.first) {
    const aggregate = {...participants.first, id: 'combined-contribution',
      name: lesson.scene.environment === 'tank' ? tr('Обе трубы', 'Both pipes') : tr('Оба мастера', 'Both workers')}
    active = [contributor(aggregate, rates.together!)]
  } else {
    active = (run === 'together' ? solos : [run]).map(solo => contributor(participants[solo], rates[solo]!))
  }
  return {...lesson.scene, actors: active, duration}
}
