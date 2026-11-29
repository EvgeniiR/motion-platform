import { isAccumulation, minutesPerPeriod, type Scalar } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { displayUnit, sceneUnits } from '../domain/units'
import { format, reader, type Problem, type Solution, type Step } from './facts'
import { divisionText } from './notation'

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
    if (!parameter || parameter.value || displayUnit(parameter.unit) !== displayUnit(units.rate)) return
    actors.add(parameter.id)
  }
  if (actors.size !== 3) return
  const period = minutesPerPeriod(scene.period)
  const timeUnit = period === 60 ? 'h' : 'min'
  const pairs = new Map<string,{rate:Rational; sample?:{amount:Rational; elapsed:Rational}}>()
  for (const relation of problem.relations ?? []) {
    if (displayUnit(relation.unit) !== displayUnit(units.rate)) continue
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
  const unit = displayUnit(units.quantity), rateUnit = displayUnit(units.rate)
  const answerUnit = question.answerUnit === 'h' ? 'h' : 'min'
  const answerTime = answerUnit === 'h' ? minutes.div(60) : minutes
  return [
    {title:'Темпы трёх пар', body:(samples.length > 0 ? 'Делим ' + format(samples[0].amount) + ' ' + unit +
      ' на время работы в ' + (period === 60 ? 'часах' : 'минутах') + '. ' : 'Из условия известны три попарных темпа. ') +
      measurements.map(m => (m.sample ? divisionText(m.sample.amount,m.sample.elapsed) + ' = ' : '') + format(m.rate) + ' ' + rateUnit).join('. ') + '.'},
    {title:liquid ? 'Общий расход трёх труб' : 'Общая производительность', body:
      (liquid ? 'В трёх парах каждая труба учтена дважды.' : 'В трёх парах каждый участник учтён дважды.') +
      ' Поэтому общий темп равен половине суммы. (' + rates.map(format).join(' + ') + ') ÷ 2 = ' + format(combined) + ' ' + rateUnit + '.',
      moment:{minutes:'0',caption:'Начало совместной работы'}},
    {title:'Время совместной работы', body:(initial.cmp(0) !== 0 ? 'Осталось ' + format(target) + ' − ' + format(initial) + ' = ' + format(remaining) + ' ' + unit + '. ' : '') +
      divisionText(remaining,combined) + ' = ' + format(elapsed) + ' ' + displayUnit(timeUnit) +
      (timeUnit === answerUnit ? '' : ' = ' + format(answerTime) + ' ' + displayUnit(answerUnit)) + '.',
      moment:{minutes:minutes.toString(),caption:'Цель достигнута'}}
  ]
}
