import { minutesPerPeriod, type Actor, type Lesson, type Scene, type SoloRun, type WorkComparisonFact, type WorkRun } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { displayUnit, resolveQuantity, sceneUnits } from '../domain/units'
import { validateLesson } from '../domain/validation'
import { Contradiction, format, project, type Solution, type Step, Unproved } from './facts'
import { stockAnswerUnit } from '../domain/workRate'
import { divisionText } from './notation'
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
  if (!lesson.workComparison || lesson.question.kind !== 'stockTarget') throw new Unproved('Выберите опыты для сравнения.')
  const {facts} = lesson.workComparison
  const {scene} = lesson
  const start = resolveQuantity(scene.initialStock ?? '0', [], scene.unit)
  const target = resolveQuantity(lesson.question.target, [], scene.unit)
  const amount = target.sub(start)
  if (amount.cmp(0) <= 0) throw new Contradiction('Для опыта с положительной производительностью цель должна быть выше начального количества.')
  if (scene.environment === 'tank' && target.cmp(resolveQuantity(scene.extent, [], scene.unit)) > 0)
    throw new Contradiction('Целевой объём превышает вместимость бассейна.')

  const participants = actors(lesson)
  const names = {first: participants.first.name, second: participants.second.name, together: 'Вместе'}
  const period = q(minutesPerPeriod(scene.period))
  const timeUnit = scene.period === 'hour' ? 'ч' : 'мин'
  const rateUnit = displayUnit(sceneUnits(scene).rate)
  const durations: RunValues = {}
  const rates: RunValues = {}
  const steps: Step[] = []
  let difference: Rational | undefined // t₂ − t₁, in minutes.
  let limitation: Unproved | undefined
  const rate = (t: Rational) => amount.div(t.div(period))
  function setTime(run: WorkRun, time: Rational) {
    if (time.cmp(0) <= 0) throw new Contradiction('Время выполнения в каждом опыте должно быть положительным.')
    if (durations[run] && durations[run].cmp(time) !== 0)
      throw new Contradiction('Указанные времена не согласуются в опыте «' + names[run] + '».')
    durations[run] = time
    rates[run] = rate(time)
  }

  for (const fact of facts) {
    const time = minutes(fact)
    if (fact.kind === 'completion') {
      setTime(fact.run, time)
      const elapsed = time.div(period)
      const conversion = displayUnit(fact.unit) === timeUnit ? '' :
        format(q(fact.value)) + ' ' + displayUnit(fact.unit) + ' = ' + format(elapsed) + ' ' + timeUnit + '. '
      steps.push({title: 'Опыт «' + names[fact.run] + '»',
        body: conversion + 'За ' + format(elapsed) + ' ' + timeUnit + ' прибавилось ' + format(amount) + ' ' +
          displayUnit(scene.unit) + '. Темп равен ' + divisionText(amount, elapsed) + ' = ' + format(rates[fact.run]!) + ' ' + rateUnit + '.',
        moment: {minutes: time.toString(), workRun: fact.run, caption: 'Окончание опыта «' + names[fact.run] + '»'}})
    } else {
      if (time.cmp(0) < 0) throw new Contradiction('Разность для более долгого опыта должна быть неотрицательной.')
      const signed = fact.longer === 'second' ? time : time.mul(-1)
      if (difference && signed.cmp(difference) !== 0) throw new Contradiction('Указаны разные разности времени для одних и тех же опытов.')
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
      steps.push({title: 'Сравниваем время отдельных опытов', body: names[unknown] + ': ' + format(known) +
        (shortTime ? ' + ' : ' − ') + format(gap) + ' = ' + format(inferred) + ' мин.'})
    } else if (durations.together) {
      const joint = durations.together
      const t = {param: 't'}
      const slow = {op: 'add' as const, left: t, right: gap.toString()}
      const equation = {op: 'add' as const,
        left: {op: 'div' as const, left: '1', right: t},
        right: {op: 'div' as const, left: '1', right: slow}}
      steps.push({title: 'Выражаем долю работы за минуту',
        body: 'Пусть t — время более быстрого участника в минутах. У второго время t + ' + format(gap) +
          ' мин. Оба времени положительны. Вместе за минуту они выполняют 1/t + 1/(t + ' + format(gap) +
          ') = 1/' + format(joint) + ' общего объёма.'})
      try {
        const problem = {...project(lesson), parameters: [{id: 't', label: 't', unit: 'min'}]}
        const roots = polynomialRoots(problem, equation, q(1).div(joint).toString())!
        steps.push({title: 'Решаем уравнение', body: roots.explanation})
        for (const root of roots.roots) {
          if (root.cmp(0) <= 0) {
            steps.push({title: 'Проверяем допустимость корня', body: format(root) + ' мин не подходит, так как время должно быть положительным.'})
          } else {
            setTime(shorter, root)
            setTime(longer, root.add(gap))
            steps.push({title: 'Время каждого участника', body: names[shorter] + ' — ' + format(root) + ' мин, ' +
              names[longer] + ' — ' + format(root.add(gap)) + ' мин.'})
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
    steps.push({title: 'Складываем производительности', body: format(rates.first) + ' + ' + format(rates.second) +
      ' = ' + format(joint) + ' ' + rateUnit + '.'})
  } else if (rates.together && (rates.first || rates.second)) {
    const known = rates.first ? 'first' : 'second'
    const missing = other(known)
    const single = rates.together.sub(rates[known]!)
    if (single.cmp(0) <= 0) throw new Contradiction('При двух положительных вкладах совместный опыт заканчивается раньше каждого отдельного.')
    steps.push({title: 'Находим вклад второго участника', body: names[missing] + ': ' + format(rates.together) + ' − ' +
      format(rates[known]!) + ' = ' + format(single) + ' ' + rateUnit + '.'})
    setTime(missing, amount.div(single).mul(period))
  }
  return {durations, rates, steps, limitation}
}

export function solveWorkComparison(lesson: Lesson): Solution {
  const {durations, rates, steps, limitation} = analyzeWorkComparison(lesson)
  const run = lesson.workComparison!.questionRun
  const time = durations[run]
  if (!time) {
    if (limitation) throw limitation
    return {status: 'underdetermined', answer: 'По указанным данным время опыта неоднозначно.',
      steps: [...steps, {title: 'Сопоставляем условия', body: 'Можно выбрать разные положительные производительности, при которых выполняются все указанные условия.'}]}
  }
  const period = minutesPerPeriod(lesson.scene.period)
  const inSceneUnits = format(time.div(period)) + (period === 60 ? ' ч' : ' мин')
  const answer = stockAnswerUnit(lesson) === 'h' ? format(time.div(60)) + ' ч' : format(time) + ' мин'
  const moment = {minutes: time.toString(), workRun: run, caption: 'Цель достигнута'}
  const amount = rates[run]!.mul(time.div(period))
  return {status: 'solved', answer, moment, steps: [...steps, {
    title: 'Определяем время опыта', body: divisionText(amount, rates[run]!) + ' = ' + inSceneUnits + (answer === inSceneUnits ? '' : ' = ' + answer) + '.', moment,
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
      name: lesson.scene.environment === 'tank' ? 'Обе трубы' : 'Оба мастера'}
    active = [contributor(aggregate, rates.together!)]
  } else {
    active = (run === 'together' ? solos : [run]).map(solo => contributor(participants[solo], rates[solo]!))
  }
  return {...lesson.scene, actors: active, duration}
}
