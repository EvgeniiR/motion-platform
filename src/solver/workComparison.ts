import { comparisonSoloSubject, isWholeOrder } from '../content/workComparisonText'
import { actorProseName } from '../content/actorProseName'
import { tr } from '../i18n/messages'
import { minutesPerPeriod, periodTimeUnit, type Actor, type Lesson, type Scene, type SoloRun, type WorkComparisonFact, type WorkRun } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { displayQuantityUnit, displayUnit, resolveQuantity, sceneUnits, unitConversion } from '../domain/units'
import { validateLesson } from '../domain/validation'
import { Contradiction, format, project, sentence, type Solution, type Step, Unproved } from './facts'
import { formatWorkTime, stockAnswerUnit } from '../domain/workRate'
import { divisionText, rateNumber, rateUnitInProse, timeAtRate } from './notation'
import { factoredQuadratic, polynomialRoots } from './polynomial'
import { flowModel, modelTable, workModel, type ModelTable } from './modelTable'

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
  soloEquation?:string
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
  const normalizedJoint = facts.some(fact => fact.kind === 'difference') &&
    !facts.some(fact => fact.kind === 'completion' && fact.run !== 'together')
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
  const periodUnit = periodTimeUnit(scene.period)
  const timeUnit = displayUnit(periodUnit)
  const perPeriod = scene.period === 'day' ? tr('за день', 'per day') :
    scene.period === 'hour' ? tr('за час', 'per hour') : tr('за минуту', 'per minute')
  const rateUnit = sceneUnits(scene).rate
  const rateHeading = displayUnit(rateUnit)
  const amountHeading = displayUnit(scene.unit)
  const durations: RunValues = {}
  const rates: RunValues = {}
  const steps: Step[] = []
  let difference: Rational | undefined // t₂ − t₁, in minutes.
  let gapConversion = ''
  let soloEquation:string | undefined
  let limitation: Unproved | undefined
  const rate = (t: Rational) => amount.div(t.div(period))
  const showRate = (value: Rational) => rateNumber(rateUnit, value)
  const trialHeading = tr('Опыт', 'Trial')
  const quantities = tank ? flowModel : workModel
  const trialTable = (rows: ModelTable['rows']) => quantities(rows, rateHeading, timeUnit, amountHeading, trialHeading)
  function trialRow(run: WorkRun, rateText: string, timeText: string): ModelTable['rows'][number] {
    return {label: names[run], values: [rateText, timeText, format(amount)]}
  }
  function rateRow(run: WorkRun, duration: Rational, timeText?: string): ModelTable['rows'][number] {
    const elapsed = duration.div(period)
    const rateValue = rate(duration)
    return trialRow(run, divisionText(amount, elapsed) + ' = ' + showRate(rateValue), timeText ?? format(elapsed))
  }
  function setTime(run: WorkRun, time: Rational) {
    if (time.cmp(0) <= 0) throw new Contradiction(tr('Время выполнения в каждом опыте должно быть положительным.', 'Each trial must have a positive completion time.'))
    if (durations[run] && durations[run].cmp(time) !== 0)
      throw new Contradiction(tr('Указанные времена не согласуются в опыте «{{0}}».', 'The given completion times disagree for the trial “{{0}}”.', names[run]))
    durations[run] = time
    rates[run] = rate(time)
  }

  for (const fact of facts) {
    const time = minutes(fact)
    const elapsed = time.div(period)
    const conversion = fact.unit === periodUnit ? '' :
      format(q(fact.value)) + ' ' + displayUnit(fact.unit) + ' = ' + format(elapsed) + ' ' + timeUnit + '. '
    if (fact.kind === 'completion') {
      setTime(fact.run, time)
      const quantity = format(amount) + ' ' + displayQuantityUnit(scene.unit, amount)
      const measurement = tank ? tr('За {{0}} {{1}} поступило {{2}} воды', 'In {{0}} {{1}}, the volume increased by {{2}}', format(elapsed), timeUnit, quantity)
        : wholeJob ? tr('За {{0}} {{1}} выполнена вся работа. Примем её объём за 1', 'The whole job takes {{0}} {{1}}. Count the job as one unit of work', format(elapsed), timeUnit)
          : tr('За {{0}} {{1}} выполнено {{2}}', 'Work completed in {{0}} {{1}} totals {{2}}', format(elapsed), timeUnit, quantity)
      const calculation = divisionText(amount, elapsed) + ' = ' + showRate(rates[fact.run]!) + ' ' + rateUnitInProse(rateUnit, rates[fact.run]!)
      const remaining = start.cmp(0) === 0 ? '' : sentence(tr('До цели остаётся {{0}} − {{1}} = {{2}}', 'The amount still needed is {{0}} − {{1}} = {{2}}', format(target), format(start), quantity)) + ' '
      const rateSentence = tank ? tr('Расход воды равен {{0}}', 'The flow rate is {{0}}', calculation)
        : tr('Производительность равна {{0}}', 'The work rate is {{0}}', calculation)
      steps.push({title: normalizedJoint ? tr('Время совместного опыта', 'Joint completion time')
        : tank ? tr('Расход воды · {{0}}', 'Flow rate · {{0}}', names[fact.run]) : tr('Производительность · {{0}}', 'Work rate · {{0}}', names[fact.run]),
        body: conversion + remaining + sentence(measurement) + (normalizedJoint ? '' : ' ' + sentence(rateSentence)),
        moment: {minutes: time.toString(), workRun: fact.run, caption: tank ? tr('Набран заданный объём · {{0}}', 'Required volume reached · {{0}}', names[fact.run])
          : tr('Работа выполнена · {{0}}', 'Work completed · {{0}}', names[fact.run])}})
    } else {
      if (time.cmp(0) < 0) throw new Contradiction(tr('Разность для более долгого опыта должна быть неотрицательной.', 'The extra time taken by the longer trial must be nonnegative.'))
      const signed = fact.longer === 'second' ? time : time.mul(-1)
      if (difference && signed.cmp(difference) !== 0) throw new Contradiction(tr('Указаны разные разности времени для одних и тех же опытов.', 'The givens specify different time differences for the same two trials.'))
      difference = signed
      gapConversion = conversion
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
      const inferTime = format(known.div(period)) + (shortTime ? ' + ' : ' − ') + format(gap.div(period)) + ' = ' + format(inferred.div(period))
      const measured = other(unknown)
      steps.push({title: tr('Сравниваем время отдельных опытов', 'Compare the individual completion times'),
        body: gapConversion + (shortTime ? tr('К меньшему времени прибавляем разницу.', 'Add the difference to the shorter time.')
          : tr('Из большего времени вычитаем разницу.', 'Subtract the difference from the longer time.')) +
          ' ' + tr('По условию количество в обоих опытах одинаковое. Делим его на время каждого опыта.', 'Both trials complete the same amount. Divide this amount by the duration of each trial.'),
        model: trialTable([rateRow(measured, known), rateRow(unknown, inferred, inferTime)])})
    } else if (durations.together) {
      const joint = durations.together.div(period)
      const extra = gap.div(period)
      const t = {param: 't'}
      const sameDuration = extra.cmp(0) === 0
      const slow = sameDuration ? t : {op: 'add' as const, left: t, right: extra.toString()}
      const equation = {op: 'add' as const,
        left: {op: 'div' as const, left: '1', right: t},
        right: {op: 'div' as const, left: '1', right: slow}}
      const share = q(1).div(joint)
      const normalization = tank ? tr('За единицу примем объём, который нужно добавить.', 'Count the volume still to be added as one unit.')
        : wholeJob ? tr('Всю работу примем за 1.', 'Count the whole job as one unit.')
          : tr('За единицу примем оставшуюся работу ({{0}} {{1}}).', 'Count the remaining work ({{0}} {{1}}) as one unit.',
            format(amount), displayQuantityUnit(scene.unit, amount))
      const slowTime = sameDuration ? 't' : 't + ' + format(extra)
      const slowFraction = sameDuration ? '1/t' : '1/(' + slowTime + ')'
      const equationText = '1/t + ' + slowFraction + ' = ' + share.toString()
      const introduction = tr('Пусть {{0}} достигает цели за t {{1}}.', 'Suppose {{0}} reaches the target in t {{1}}.',
        comparisonSoloSubject(lesson,shorter),timeUnit)
      const comparison = sameDuration ? tr('Длительности двух отдельных опытов равны.', 'Both solo trials take the same time.')
        : tr('Для более долгого опыта прибавляем разницу.', 'Add the difference for the longer trial.')
      steps.push({title:tr('Время по отдельности','Individual completion times'), methodKey:'joint-completion:individual-times',
        body: [normalization, introduction, gapConversion + comparison, tr('Чтобы найти долю {{0}}, делим 1 на время выполнения.',
          'Divide 1 by the completion time to find the fraction completed {{0}}.', perPeriod)].join(' '),
        model:modelTable(tr('Опыты по отдельности и вместе', 'Solo and joint trials'), [
          tr('Доля {{0}}', 'Fraction {{0}}', perPeriod),
          tr('Длительность, {{0}}', 'Duration, {{0}}', timeUnit),
          tr('Весь объём', 'Whole amount'),
        ], [
          {label:names[shorter],values:['1/t','t','1']},
          {label:names[longer],values:[slowFraction,slowTime,'1']},
          {label:names.together,values:[share.toString(),format(joint),'1']},
        ], trialHeading)})
      steps.push({title:tr('Складываем доли за одно и то же время','Add the fractions per unit of time'), methodKey:'joint-completion:fraction-equation',
        body:tr('Сумма двух отдельных долей за одно и то же время равна доле в совместном опыте.',
          'The two individual fractions completed in the same amount of time add up to the fraction completed in the joint trial.') + '\n' + equationText + '.'})
      try {
        const problem = {...project(lesson), parameters: [{id: 't', label: 't', unit: timeUnit}]}
        const roots = polynomialRoots(problem, equation, share.toString())!
        const factorization = roots.roots.every(root => root.denominator === 1n && root.abs().cmp(100) <= 0)
          ? factoredQuadratic(roots) : undefined
        const possible = roots.roots.map(value => format(value).replace(/^-/,'−')).join(tr(' и ',' and '))
        // Use integer coefficients for the slower time and clear the joint rate in the same step.
        const factor = (value: bigint) => value === 1n ? '' : String(value)
        const slowerFactor = sameDuration ? '' : '(' + factor(extra.denominator) + 't + ' + extra.numerator + ')'
        const multiplier = factor(share.denominator) + 't' + slowerFactor
        const clearedLeft = sameDuration ? String(2n * share.denominator)
          : factor(share.denominator) + slowerFactor + ' + ' + factor(share.denominator * extra.denominator) + 't'
        const clearedRight = factor(share.numerator) + 't' + slowerFactor
        const rewrite = extra.denominator === 1n ? '' : tr('Дробь {{0}} запишем как {{1}}. ',
          'Rewrite {{0}} as {{1}}. ', slowFraction, extra.denominator + '/' + slowerFactor)
        const reduction = rewrite + tr('При t > 0 умножаем обе части на {{0}}. Получаем {{1}} = {{2}}. ',
          'For t > 0, multiply both sides by {{0}}. This gives {{1}} = {{2}}. ', multiplier, clearedLeft, clearedRight)
        soloEquation = reduction + (factorization && roots.expandedEquation
          ? tr('Вычитаем левую часть из правой и приравниваем разность к нулю. После упрощения получаем {{0}}. Разложение на множители даёт {{1}}. Корни — {{2}}.',
            'Subtract the left side from the right and set the difference to zero. Simplifying gives {{0}}. Factor to get {{1}}. The roots are {{2}}.',
            roots.expandedEquation,factorization,possible)
          : roots.explanation)
        steps.push({title:tr('Решаем уравнение','Solve the equation'), methodKey:'joint-completion:solve-equation', body:soloEquation})
        for (const root of [...roots.roots].sort((a, b) => a.cmp(b))) {
          if (root.cmp(0) <= 0) {
            steps.push({title:tr('Выбираем допустимое время','Choose the feasible time'), methodKey:'joint-completion:reject-nonpositive',
              body:tr('Корень {{0}} {{1}} не подходит, так как время должно быть положительным.',
                'Reject {{0}} {{1}} because completion time must be positive.',format(root).replace(/^-/,'−'),timeUnit)})
          } else {
            const slower = root.add(extra)
            setTime(shorter, root.mul(period))
            setTime(longer, slower.mul(period))
            steps.push({title:tr('Проверяем оба времени','Check both completion times'), methodKey:'joint-completion:check-times',
              body:tr('{{0}} — {{1}} {{4}}, {{2}} — {{1}} + {{3}} = {{5}} {{4}}. Доли {{6}} дают {{7}} + {{8}} = {{9}}, как в совместном опыте.',
                '{{0}} takes {{1}} {{4}} and {{2}} takes {{1}} + {{3}} = {{5}} {{4}}. The fractions completed {{6}} add to {{7}} + {{8}} = {{9}}, as in the joint trial.',
                actorProseName(participants[shorter],'start'),format(root),actorProseName(participants[longer]),format(extra),timeUnit,format(slower),
                perPeriod,q(1).div(root).toString(),q(1).div(slower).toString(),share.toString())})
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
    if (!facts.some(f => f.kind === 'completion' && f.run === 'together')) {
      const sum = showRate(rates.first) + ' + ' + showRate(rates.second) + ' = ' + showRate(joint)
      steps.push({title: tank ? tr('Складываем расходы воды', 'Add the flow rates') : tr('Складываем производительности', 'Add the individual work rates'),
        body: sum + ' ' + rateUnitInProse(rateUnit, joint) + '.',
        model: difference === undefined ? trialTable([
          rateRow('first', durations.first!),
          rateRow('second', durations.second!),
          trialRow('together', sum, timeAtRate(amount,joint,rateUnit)),
        ]) : undefined})
    }
  } else if (rates.together && (rates.first || rates.second)) {
    const known = rates.first ? 'first' : 'second'
    const missing = other(known)
    const single = rates.together.sub(rates[known]!)
    if (single.cmp(0) <= 0) throw new Contradiction((tank ? tr('Когда вода поступает из обеих труб, нужный объём набирается быстрее, чем при работе одной трубы.', 'With both pipes supplying water, the required volume must be reached sooner than with either pipe alone.')
      : tr('Если производительность каждого положительна, вместе они справятся быстрее, чем по отдельности.', 'With two positive work rates, the pair must finish sooner than either person working alone.')))
    const subtraction = showRate(rates.together) + ' − ' + showRate(rates[known]!) + ' = ' + showRate(single)
    steps.push({title: tank ? tr('Расход воды · {{0}}', 'Flow rate · {{0}}', names[missing]) : tr('Производительность · {{0}}', 'Work rate · {{0}}', names[missing]),
      body: (tank ? tr('Вычитаем известный расход одной трубы из общего расхода двух труб. Получаем ', 'Subtract the flow of “{{0}}” from the combined flow. The flow through “{{1}}” is ', names[known], names[missing])
        : tr('Вычитаем известную производительность одного участника из совместной производительности. Получаем ', 'Subtract the known individual rate from the combined rate. The other rate is ', names[known], names[missing])) +
        subtraction + ' ' + rateUnitInProse(rateUnit, single) + '.',
      model: trialTable([
        rateRow('together', durations.together!),
        rateRow(known, durations[known]!),
        trialRow(missing, subtraction, timeAtRate(amount,single,rateUnit)),
      ])})
    setTime(missing, amount.div(single).mul(period))
  }
  return {durations, rates, steps, limitation, soloEquation}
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
  const elapsed = time.div(period)
  const inSceneUnits = formatWorkTime(elapsed, periodTimeUnit(lesson.scene.period), format(elapsed))
  const answerUnit = stockAnswerUnit(lesson)
  const requested = time.mul(unitConversion('min', answerUnit)!)
  const answer = formatWorkTime(requested, answerUnit, format(requested))
  const who = run === 'together' ? tr('Вместе', 'Together') : actors(lesson)[run].name
  const moment = {minutes: time.toString(), workRun: run, caption: tr('Цель достигнута · {{0}}', 'Target reached · {{0}}', who)}
  const amount = rates[run]!.mul(time.div(period))
  const rateUnit = sceneUnits(lesson.scene).rate
  if (lesson.workComparison!.facts.some(f => f.kind === 'difference') && run !== 'together' && !lesson.workComparison!.facts.some(f => f.kind === 'completion' && f.run !== 'together')) {
    const last = steps.at(-1)!
    return {status:'solved', answerKey:time.toString(), answer, moment,
      steps:[...steps.slice(0,-1), {...last, moment, body:last.body + (answer === inSceneUnits ? '' : ' ' + inSceneUnits + ' = ' + answer + '.')} ]}
  }
  return {status: 'solved', answerKey:time.toString(), answer, moment, steps: [...steps, {
    title: tank ? tr('Время наполнения', 'Filling time') : tr('Время выполнения работы', 'Time to complete the work'), body: (tank
      ? tr('Чтобы найти время наполнения, делим недостающий объём воды на расход. ', 'Divide the volume still needed by the flow rate. ', who)
      : tr('Делим оставшуюся работу на найденную производительность. ', 'Divide the remaining work by the work rate just found. ', who)) + timeAtRate(amount, rates[run]!, rateUnit) + ' = ' + inSceneUnits + (answer === inSceneUnits ? '' : ' = ' + answer) + '.', moment,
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
