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
  if (distanceLegs) {
    steps.push({title:'Обозначаем весь путь', body:'Пусть S — весь пройденный путь. Найдём время каждого участка, разделив его длину на скорость.'})
    const times = legs.map(({distance, speed}, i) => {
      const share = distance.div(total)
      steps.push({title:'Участок ' + (i + 1), body:'Длина участка равна (' + format(share) + ')·S. При скорости '
        + format(speed) + ' ' + rateUnit + ' время равно S·(' + divisionText(share, speed) + ').'})
      return divisionText(share, speed)
    })
    steps.push({title:'Делим путь на суммарное время', body:'Время всего пути t = S·(' + times.join(' + ')
      + '). Сокращаем S в отношении S / t. Средняя скорость равна 1 ÷ (' + times.join(' + ') + ') = ' + result.answer + '.'})
  } else if (timeLegs) {
    steps.push({title:'Обозначаем всё время', body:'Пусть T — длительность всего промежутка. Умножим скорость каждого участка на его долю времени.'})
    const products = legs.map(({time, speed}, i) => {
      const share = time.div(elapsed)
      const product = format(speed) + ' × (' + format(share) + ')'
      steps.push({title:'Участок ' + (i + 1), body:'Участок занимает (' + format(share) + ')·T. Путь на нём равен ' + product + '·T.'})
      return product
    })
    steps.push({title:'Делим суммарный путь на время', body:'Весь путь S = (' + products.join(' + ')
      + ')·T. Сокращаем T в отношении S / T и получаем ' + result.answer + '.'})
  } else {
    steps.push({title:'Выбираем масштаб для расчёта', body:'Длины и длительности пропорциональны величине «' + scale.label
      + '». При увеличении этой величины в одно и то же число раз возрастают путь и время. Их отношение сохраняется. '
      + 'Рассчитаем его для условного значения 1 ' + unitName(scale.unit) + '.'})
    steps.push(...result.steps.map(({title, body}) => ({title, body})))
  }
  return {status:'solved', answer:result.answer, steps}
}
