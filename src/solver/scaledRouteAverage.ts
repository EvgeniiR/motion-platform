import { tr } from '../i18n/messages'
import { riverCurrent, isLinearRoute, type Scalar } from '../domain/model'
import { q } from '../domain/rational'
import { sceneUnits } from '../domain/units'
import { format, reader, type Problem, type Solution, type Step, unitName } from './facts'
import { premises } from './intervals'
import { divisionText } from './notation'
import { bindCandidate } from './relations'
import { routeAnswer } from './route'

/** Scaling all lengths and times by the same positive factor preserves each
 * contact, its order and each velocity. Check homogeneity on the authored
 * inputs before using a unit-scale route to compute the invariant ratio. */
export function scaledRouteAverage(problem: Problem): Solution | undefined {
  const {scene, question} = problem
  if (question.kind !== 'averageSpeed' || !isLinearRoute(scene.environment) || scene.actors.length !== 1) return
  const actor = scene.actors[0]
  if (actor.id !== question.actorId || actor.stages.some(s => s.graph)) return
  const free = problem.parameters.filter(p => p.value === undefined && !problem.substitutions?.has(p.id))
  if (free.length !== 1) return
  const [scale] = free
  const lower = scale.domain?.min
  if (lower === undefined || q(lower).cmp(0) < 0 || q(lower).cmp(0) === 0 && !scale.domain?.minExclusive) return
  const units = sceneUnits(scene)
  const read = reader(problem)
  const homogeneous = (value: Scalar, unit: string) => {
    const linear = read(value, unit)
    return linear.constant.cmp(0) === 0 && [...linear.terms.keys()].every(id => id === scale.id)
  }
  if (!homogeneous(question.fromMinutes, units.time) ||
      'toMinutes' in question && !homogeneous(question.toMinutes, units.time) ||
      read(riverCurrent(scene, actor), units.rate).terms.size) return
  for (const {rate, start} of actor.stages) {
    if (read(rate, units.rate).terms.size) return
    if (start.kind === 'time' || start.kind === 'afterPrevious') {
      if (!homogeneous(start.minutes, units.time)) return
    } else if (start.kind === 'distance') {
      if (!homogeneous(start.distance, units.quantity)) return
    } else {
      const mark = scene.landmarks.find(mark => mark.id === start.markId)
      if (!mark || !homogeneous({op:'sub', left:mark.at, right:actor.initial}, units.quantity)) return
    }
  }
  // Neither the drawing extent nor the actor's length enters a path integral.
  const normalized = bindCandidate(problem, scale.id, q(1))
  const unitRoute = {...normalized, scene:{...scene, extent:'1', actors:[{...actor, length:undefined}]}}
  const proof = premises(unitRoute)
  const result = routeAnswer(unitRoute, proof, question)
  const evidence = result.evidence
  if (result.status !== 'solved' || evidence?.kind !== 'route') return
  const rows = evidence.rows
  const elapsed = q(rows.at(-1)!.minutes).sub(rows[0].minutes).div(proof.period)
  const total = q(rows.at(-1)!.value)
  const legs = rows.slice(1).map((row, i) => {
    const distance = q(row.value).sub(rows[i].value)
    const time = q(row.minutes).sub(rows[i].minutes).div(proof.period)
    return {distance, time, speed:distance.div(time)}
  })
  const rateUnit = unitName(units.rate)
  const steps: Step[] = []
  const distanceLegs = actor.stages[0]?.start.kind === 'time' &&
    actor.stages.slice(1).every(s => s.start.kind === 'reaches' || s.start.kind === 'distance') &&
    legs.every(leg => leg.distance.cmp(0) > 0)
  const timeLegs = actor.stages.every(s => s.start.kind === 'time' || s.start.kind === 'afterPrevious')
  if (distanceLegs && legs.length > 1 && legs.every(leg => leg.distance.cmp(legs[0].distance) === 0)) {
    const count = legs.length
    const times = legs.map(leg => divisionText(q(1), leg.speed))
    const perLeg = legs.reduce((sum,leg) => sum.add(q(1).div(leg.speed)),q(0))
    steps.push({title:tr('Равные участки','Equal legs'),body:tr('Обозначим длину одного участка через d. Таких участков {{0}}, значит, весь путь равен {{0}}d.',
      'Let d be the length of one leg. There are {{0}} equal legs, so the total distance is {{0}}d.',count)})
    steps.push({title:tr('Время в пути','Travel time'),body:tr('Время на каждом участке равно его длине, делённой на скорость. Складываем времена. t = d·({{0}}) = d·({{1}}).',
      'Each leg takes its length divided by its speed. Adding these times gives t = d·({{0}}) = d·({{1}}).',times.join(' + '),perLeg.toString())})
    steps.push({title:tr('Средняя скорость','Average speed'),body:tr('Делим весь путь {{0}}d на время t. Сокращаем d и получаем {{1}} = {{2}}.',
      'Divide the total distance {{0}}d by t. Cancel d to get {{1}} = {{2}}.',count,divisionText(q(count),perLeg),result.answer)})
  } else if (distanceLegs) {
    steps.push({title:tr('Обозначаем весь путь', 'Define the total distance'), body:tr('Пусть S — весь пройденный путь. Чтобы найти время движения на каждом участке, разделим его длину на скорость.',
      'Let S be the total distance travelled. Divide the length of each leg by its speed to find its duration.')})
    const times = legs.map(({distance, speed}, i) => {
      const share = distance.div(total)
      steps.push({title:tr('Участок {{0}}', 'Leg {{0}}', (i + 1)), body:tr('Длина участка равна {{0}}·S. При скорости {{1}} {{2}} время равно S·({{3}}).',
        'This leg has length {{0}}·S. At {{1}} {{2}}, it takes S·({{3}}).',
        format(share), format(speed), rateUnit, divisionText(share, speed))})
      return divisionText(share, speed)
    })
    steps.push({title:tr('Делим путь на суммарное время', 'Divide the total distance by the total time'), body:tr('Общее время в пути t = S·({{0}}). Сокращаем S в отношении S / t. Средняя скорость равна 1 ÷ ({{0}}) = {{1}}.',
      'The total time is t = S·({{0}}). Cancel S in the ratio S / t. The average speed is 1 ÷ ({{0}}) = {{1}}.',
      times.join(' + '), result.answer)})
  } else if (timeLegs) {
    steps.push({title:tr('Обозначаем всё время', 'Define the total time'), body:tr('Пусть T — общее время в пути. Умножим скорость каждого участка на его долю времени.',
      'Let T be the total time. Multiply each speed by the fraction of time spent travelling at that speed.')})
    const products = legs.map(({time, speed}, i) => {
      const share = time.div(elapsed)
      const product = format(speed) + ' × (' + format(share) + ')'
      steps.push({title:tr('Участок {{0}}', 'Leg {{0}}', (i + 1)), body:tr('На этот участок приходится {{0}}·T времени. Путь на нём равен {{1}}·T.',
        'Time spent on this leg is {{0}}·T. The distance covered is {{1}}·T.',
        format(share), product)})
      return product
    })
    steps.push({title:tr('Делим суммарный путь на время', 'Divide the total distance by the total time'), body:tr('Весь путь S = ({{0}})·T. Сокращаем T в отношении S / T и получаем {{1}}.',
      'The total distance is S = ({{0}})·T. Cancel T in S / T to obtain {{1}}.',
      products.join(' + '), result.answer)})
  } else {
    steps.push({title:tr('Выбираем масштаб для расчёта', 'Choose a scale for the calculation'), body:tr('Длины и длительности пропорциональны величине «{{0}}». При увеличении этой величины в одно и то же число раз возрастают путь и время. Их отношение сохраняется. Рассчитаем его для условного значения 1 {{1}}.',
      'Both distances and times are proportional to “{{0}}”. Multiplying this quantity by a factor multiplies the total distance and time by that same factor, so their ratio stays constant. Calculate the ratio with the quantity set to 1 {{1}}.',
      scale.label, unitName(scale.unit))})
    steps.push(...result.steps.map(({title, body}) => ({title, body})))
  }
  return {status:'solved', answerKey:result.answerKey, answer:result.answer, steps}
}
