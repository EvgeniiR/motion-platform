import { tr } from '../i18n/messages'
import { isAccumulation, minutesPerPeriod, type Scalar } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { displayQuantityUnit, displayUnit, sceneUnits } from '../domain/units'
import { format, reader, type Problem, type Solution, type Step } from './facts'
import { divisionText, rateUnitInProse } from './notation'

/** Three distinct edges on the three active contributors count every rate twice. */
export function pairedContributions(problem:Problem, result:Solution): Step[] | undefined {
  const {scene, question} = problem
  const evidence = result.evidence
  if (question.kind !== 'stockTarget' || !isAccumulation(scene.environment) || scene.independentStocks ||
    scene.actors.length !== 3 || evidence?.kind !== 'stock') return
  const units = sceneUnits(scene)
  const read = reader(problem)
  const actors = new Set<string>()
  for (const actor of scene.actors) {
    const [stage] = actor.stages
    if (actor.stages.length !== 1 || stage.start.kind !== 'time' || read(stage.start.minutes,'min').exact().cmp(0) !== 0 ||
      typeof stage.rate === 'string' || !('param' in stage.rate) || stage.docked || stage.graph) return
    const id = stage.rate.param
    const parameter = problem.parameters.find(p => p.id === id)
    if (!parameter || parameter.value || displayUnit(parameter.unit, 'en') !== displayUnit(units.rate, 'en')) return
    actors.add(parameter.id)
  }
  if (actors.size !== 3) return
  const period = minutesPerPeriod(scene.period)
  const timeUnit = period === 60 ? 'h' : 'min'
  const pairs = new Map<string,{rate:Rational; sample?:{amount:Rational; elapsed:Rational}}>()
  for (const relation of problem.relations ?? []) {
    if (displayUnit(relation.unit, 'en') !== displayUnit(units.rate, 'en')) continue
    for (const [sum, given] of [[relation.left,relation.right],[relation.right,relation.left]]) {
      if (typeof sum === 'string' || !('op' in sum) || sum.op !== 'add') continue
      const member = (term:Scalar) => typeof term === 'object' && 'param' in term && actors.has(term.param) ? term.param : undefined
      const a = member(sum.left), b = member(sum.right)
      if (!a || !b || a === b) continue
      const rate = read(given,units.rate).exact()
      if (rate.cmp(0) <= 0) return
      let sample
      if (typeof given === 'object' && 'op' in given && given.op === 'div') {
        const amount = read(given.left,units.quantity).exact()
        const elapsed = read(given.right,timeUnit).exact()
        if (amount.cmp(0) <= 0 || elapsed.cmp(0) <= 0 || amount.div(elapsed).cmp(rate) !== 0) return
        sample = {amount,elapsed}
      }
      pairs.set(JSON.stringify([a,b].sort()),{rate,sample})
    }
  }
  if (pairs.size !== 3) return
  const measurements = [...pairs.values()]
  const samples = measurements.flatMap(p => p.sample ? [p.sample] : [])
  const rates = measurements.map(p => p.rate)
  const combined = rates.reduce((a,b) => a.add(b)).div(2)
  const initial = read(scene.initialStock ?? '0', units.quantity).exact()
  const target = read(question.target,units.quantity).exact()
  const remaining = target.sub(initial)
  if (remaining.cmp(0) <= 0 || rates.some(pair => combined.cmp(pair) <= 0) ||
    samples.some(sample => sample.amount.cmp(samples[0].amount) !== 0)) return
  const elapsed = remaining.div(combined)
  const minutes = elapsed.mul(period)
  if (q(evidence.rows.at(-1)!.minutes).cmp(minutes) !== 0) return
  const liquid = scene.environment === 'tank'
  const unit = displayQuantityUnit(units.quantity, remaining), rateUnit = rateUnitInProse(units.rate, combined)
  const answerUnit = question.answerUnit === 'h' ? 'h' : 'min'
  const answerTime = answerUnit === 'h' ? minutes.div(60) : minutes
  const wholeJob = !liquid && samples.length > 0 && samples[0].amount.cmp(1) === 0 && displayUnit(units.quantity, 'en') === 'job'
  return [
    {title:liquid ? tr('Расход воды для каждой пары труб', 'Flow rate for each pair of pipes') : tr('Производительность каждой пары', 'Work rate for each pair'), body:(wholeJob ? tr('Примем объём одной работы за 1. Для каждой пары разделим 1 на её время работы. ', 'Count one job as one unit of work. Divide 1 by the time each pair takes. ')
      : samples.length > 0 ? tr('Делим {{0}} {{1}} на время работы в {{2}}. ', 'Divide {{0}} {{1}} by the time in {{2}}. ', format(samples[0].amount), displayQuantityUnit(units.quantity, samples[0].amount),
        period === 60 ? tr('часах', 'hours') : tr('минутах', 'minutes')) : (liquid ? tr('Известен расход воды для каждой пары труб. ', 'The flow rate for each pair of pipes is given. ') : tr('Известна производительность каждой пары. ', 'The work rate for each pair is given. '))) +
      measurements.map(m => (m.sample ? divisionText(m.sample.amount,m.sample.elapsed) + ' = ' : '') + format(m.rate) + ' ' + rateUnitInProse(units.rate, m.rate)).join('. ') + '.'},
    {title:liquid ? tr('Общий расход трёх труб', 'Combined flow rate of all three pipes') : tr('Общая производительность', 'Combined work rate'), body:
      (liquid ? tr('В трёх парах каждая труба учтена дважды.', 'Each pipe occurs in two of the three pairs.') : tr('В трёх парах каждый участник учтён дважды.', 'Each participant occurs in two of the three pairs.')) +
      tr(' Складываем три результата и делим сумму пополам. ({{0}}) ÷ 2 = {{1}} {{2}}.', ' Add the three rates and divide the sum by two. ({{0}}) ÷ 2 = {{1}} {{2}}.', rates.map(format).join(' + '), format(combined), rateUnit),
      moment:{minutes:'0',caption:tr('Начало совместной работы', 'Start of joint work')}},
    {title:liquid ? tr('Время наполнения', 'Filling time') : tr('Время совместной работы', 'Time working together'), body:(initial.cmp(0) !== 0 ? tr('Осталось {{0}} − {{1}} = {{2}} {{3}}. ', 'The amount remaining is {{0}} − {{1}} = {{2}} {{3}}. ', format(target), format(initial), format(remaining), unit) : '') +
      divisionText(remaining,combined) + ' = ' + format(elapsed) + ' ' + displayUnit(timeUnit) +
      (timeUnit === answerUnit ? '' : ' = ' + format(answerTime) + ' ' + displayUnit(answerUnit)) + '.',
      moment:{minutes:minutes.toString(),caption:liquid ? tr('Набран заданный объём', 'The tank reaches the given volume') : tr('Заданный объём работы выполнен', 'The given amount of work is complete')}}
  ]
}
