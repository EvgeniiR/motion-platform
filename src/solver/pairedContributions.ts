import { tr } from '../i18n/messages'
import { isAccumulation, minutesPerPeriod, type Lesson, type Scalar } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { displayQuantityUnit, displayUnit, sceneUnits } from '../domain/units'
import { format, project, reader, type Problem, type Solution, type Step, Unproved } from './facts'
import { divisionText, rateNumber, rateUnitInProse, timeAtRate } from './notation'

type PairScene = Pick<Problem, 'scene' | 'question' | 'relations'>

function pairedTrials({scene, question, relations}:PairScene, startsAtZero:(time:Scalar) => boolean) {
  if (question.kind !== 'stockTarget' || !isAccumulation(scene.environment) || scene.independentStocks || scene.actors.length !== 3) return
  const actors = new Map<string,string>()
  for (const actor of scene.actors) {
    const [stage] = actor.stages
    if (actor.stages.length !== 1 || stage.start.kind !== 'time' || !startsAtZero(stage.start.minutes) ||
      typeof stage.rate === 'string' || !('param' in stage.rate) || stage.docked || stage.graph) return
    actors.set(stage.rate.param, actor.name)
  }
  if (actors.size !== 3) return
  const unit = displayUnit(sceneUnits(scene).rate, 'en')
  const trials = new Map<string,{name:string; given:Scalar}>()
  for (const relation of relations ?? []) {
    if (displayUnit(relation.unit, 'en') !== unit) continue
    for (const [sum, given] of [[relation.left,relation.right],[relation.right,relation.left]]) {
      if (typeof sum === 'string' || !('op' in sum) || sum.op !== 'add') continue
      const member = (term:Scalar) => typeof term === 'object' && 'param' in term && actors.has(term.param) ? term.param : undefined
      const a = member(sum.left), b = member(sum.right)
      if (a && b && a !== b) trials.set(JSON.stringify([a,b].sort()), {name:[actors.get(a),actors.get(b)].join(' + '),given})
    }
  }
  if (trials.size === 3) return {actors,trials}
}

function jointCaption(tank:boolean) {
  return tank
    ? tr('Все три трубы открыты одновременно', 'All three pipes open together')
    : tr('Все трое начинают работу вместе', 'All three contributors start together')
}

export function pairedTrialCaption(lesson:Lesson) {
  const startsAtZero = (time:Scalar) => {
    try { return reader(project(lesson))(time,'min').exact().cmp(0) === 0 }
    catch (error) {
      if (!(error instanceof Unproved)) throw error
      return false
    }
  }
  if (pairedTrials(lesson, startsAtZero)) return jointCaption(lesson.scene.environment === 'tank')
}

/** Three distinct edges on the three active contributors count every rate twice. */
export function pairedContributions(problem:Problem, result:Solution) {
  const {scene, question} = problem
  const evidence = result.evidence
  const read = reader(problem)
  const paired = pairedTrials(problem, time => read(time,'min').exact().cmp(0) === 0)
  if (!paired || question.kind !== 'stockTarget' || evidence?.kind !== 'stock') return
  const {actors,trials} = paired
  if ([...actors.keys()].some(id => !problem.parameters.some(parameter => parameter.id === id && parameter.value === undefined))) return
  const units = sceneUnits(scene)
  const period = minutesPerPeriod(scene.period)
  const timeUnit = period === 60 ? 'h' : 'min'
  const pairs = new Map<string,{name:string; rate:Rational; sample?:{amount:Rational; elapsed:Rational}}>()
  for (const [key, {name,given}] of trials) {
    const rate = read(given,units.rate).exact()
    if (rate.cmp(0) <= 0) return
    let sample
    if (typeof given === 'object' && 'op' in given && given.op === 'div') {
      const amount = read(given.left,units.quantity).exact()
      const elapsed = read(given.right,timeUnit).exact()
      if (amount.cmp(0) <= 0 || elapsed.cmp(0) <= 0 || amount.div(elapsed).cmp(rate) !== 0) return
      sample = {amount,elapsed}
    }
    pairs.set(key,{name,rate,sample})
  }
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
  const caption = jointCaption(liquid)
  const startCaption = tr('{{0}. Начальное количество — {{1}} {{2}}.', '{{0}}. The starting amount is {{1}} {{2}}.',
    caption, format(initial), displayQuantityUnit(units.quantity, initial))
  const answerUnit = question.answerUnit === 'h' ? 'h' : 'min'
  const answerTime = answerUnit === 'h' ? minutes.div(60) : minutes
  const allMeasured = samples.length === measurements.length
  const wholeJob = !liquid && allMeasured && samples[0].amount.cmp(1) === 0 && displayUnit(units.quantity, 'en') === 'job'
  const showRate = (value:Rational) => rateNumber(units.rate,value)
  const steps:Step[] = [
    {title:liquid ? tr('Расход воды для каждой пары труб', 'Flow rate for each pair of pipes') : tr('Производительность каждой пары', 'Work rate for each pair'), body:(wholeJob ? tr('В трёх отдельных опытах каждая пара выполняет одну такую работу. Делим 1 на время каждой пары. ', 'Each pair completes one such job in a separate trial. Divide one unit of work by the time each pair takes. ')
      : allMeasured ? tr('Делим указанное для каждой пары количество на её время.', 'For each pair, divide its stated amount by its time.')
        : samples.length > 0 ? tr('Если для пары указаны количество и время, делим количество на время. Для остальных пар используем заданные темпы.',
          'When an amount and time are stated for a pair, divide the amount by the time. Use the given rates for the other pairs.')
        : liquid ? tr('Известен расход воды для каждой пары труб.', 'The flow rate for each pair of pipes is given.')
          : tr('Известна производительность каждой пары.', 'The work rate for each pair is given.')) +
      '\n' + measurements.map(m => {
        const rate = showRate(m.rate) + ' ' + rateUnitInProse(units.rate,m.rate)
        const source = m.sample ? divisionText(m.sample.amount,m.sample.elapsed) + ' = ' + rate
          : samples.length > 0 ? tr('{{0}} по условию', '{{0}} is given', rate) : rate
        return m.name + ' · ' + source
      }).join('.\n') + '.'},
    {title:liquid ? tr('Общий расход трёх труб', 'Combined flow rate of all three pipes') : tr('Общая производительность', 'Combined work rate'), body:
      (liquid ? tr('В трёх парах каждая труба учтена дважды.', 'Each pipe occurs in two of the three pairs.') : tr('В трёх парах каждый участник учтён дважды.', 'Each participant occurs in two of the three pairs.')) +
      tr(' Складываем три результата и делим сумму пополам. ({{0}}) ÷ 2 = {{1}} {{2}}.', ' Add the three rates and divide the sum by two. ({{0}}) ÷ 2 = {{1}} {{2}}.', rates.map(showRate).join(' + '), showRate(combined), rateUnit),
      moment:{minutes:'0',caption:startCaption}},
    {title:liquid ? tr('Время наполнения', 'Filling time') : tr('Время совместной работы', 'Time working together'), body:(initial.cmp(0) !== 0 ? tr('Осталось {{0}} − {{1}} = {{2}} {{3}}. ', 'The amount remaining is {{0}} − {{1}} = {{2}} {{3}}. ', format(target), format(initial), format(remaining), unit) : '') +
      timeAtRate(remaining,combined,units.rate) + ' = ' + format(elapsed) + ' ' + displayUnit(timeUnit) +
      (timeUnit === answerUnit ? '' : ' = ' + format(answerTime) + ' ' + displayUnit(answerUnit)) +
      (timeUnit === 'h' && answerUnit === 'h' ? ' = ' + format(minutes) + ' ' + displayUnit('min') : '') + '.',
      moment:{minutes:minutes.toString(),caption:liquid ? tr('Набран заданный объём', 'The tank reaches the given volume') : tr('Заданный объём работы выполнен', 'The given amount of work is complete')}}
  ]
  const ids = [...actors.keys()]
  const pair = (a:number,b:number) => pairs.get(JSON.stringify([ids[a],ids[b]].sort()))!.rate
  const ab = pair(0,1), ac = pair(0,2), bc = pair(1,2)
  const first = ab.add(ac).sub(bc).div(2)
  const second = ab.sub(first), third = ac.sub(first)
  const ratesUnit = displayUnit(units.rate)
  const equationSteps = [
    {title:liquid ? tr('Расходы трёх труб', 'Flow rates of the three pipes') : tr('Производительность участников', 'The individual work rates'),
      body:tr('Обозначим величины в {{0}} буквами a, b, c в таком порядке: {{1}}. Для каждой пары делим измеренное количество на время или берём известный темп. Получаем\na + b = {{2}}\na + c = {{3}}\nb + c = {{4}}',
        'Let a, b and c be the rates in {{0}} for {{1}}, respectively. For each pair use the measured amount divided by its time, or its given rate. The equations are\na + b = {{2}}\na + c = {{3}}\nb + c = {{4}}',
        ratesUnit, [...actors.values()].join(', '), showRate(ab),showRate(ac),showRate(bc))},
    {title:tr('Находим a', 'Find a'),
      body:tr('Складываем первые два уравнения и вычитаем третье. Тогда b и c сокращаются. Остаётся 2a = {{0}} + {{1}} − {{2}} = {{3}}, откуда a = {{4}} {{5}}.',
        'Add the first two equations and subtract the third. The b and c terms cancel. This leaves 2a = {{0}} + {{1}} − {{2}} = {{3}}, so a = {{4}} {{5}}.',
        showRate(ab),showRate(ac),showRate(bc),showRate(first.mul(2)),showRate(first),ratesUnit)},
    {title:tr('Находим b и c', 'Find b and c'),body:tr('Подставляем a в первые два уравнения. b = {{0}} − {{2}} = {{3}}, c = {{1}} − {{2}} = {{4}} ({{5}}).',
      'Substitute a into the first two equations. Then b = {{0}} − {{2}} = {{3}} and c = {{1}} − {{2}} = {{4}}, both in {{5}}.',
      showRate(ab),showRate(ac),showRate(first),showRate(second),showRate(third),ratesUnit)},
    {title:steps[1].title, body:tr('Теперь складываем три отдельных темпа. {{0}} + {{1}} + {{2}} = {{3}} {{4}}.',
      'Add the three individual rates. {{0}} + {{1}} + {{2}} = {{3}} {{4}}.', showRate(first),showRate(second),showRate(third),showRate(combined),rateUnit)},
    steps[2],
  ]
  const [start,...rows] = evidence.rows
  return {steps,equationSteps,evidence:{...evidence,trialCaption:caption,rows:[{...start,caption},...rows]}}
}
