import { tr } from '../i18n/messages'
import { riverCurrent, isLinearRoute, type Scalar } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { sceneUnits } from '../domain/units'
import { format, reader, type Problem, type Solution, type Step, unitName } from './facts'
import { premises } from './intervals'
import { bindCandidate } from './relations'
import { routeAnswer, travelLegLabel } from './route'
import { travelModel } from './modelTable'

function scaledQuantity(factor: Rational, symbol: string) {
  if (factor.cmp(1) === 0) return symbol
  if (factor.numerator === 1n) return symbol + '/' + factor.denominator
  return format(factor) + '·' + symbol
}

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
  const lengthUnit = unitName(units.quantity)
  const period = unitName(scene.period === 'hour' ? 'h' : 'min')
  const rowHeading = tr('Участок', 'Leg')
  const steps: Step[] = []
  const distanceLegs = actor.stages[0]?.start.kind === 'time' &&
    actor.stages.slice(1).every(s => s.start.kind === 'reaches' || s.start.kind === 'distance') &&
    legs.every(leg => leg.distance.cmp(0) > 0)
  const timeLegs = actor.stages.every(s => s.start.kind === 'time' || s.start.kind === 'afterPrevious')
  if (distanceLegs && legs.length > 1 && legs.every(leg => leg.distance.cmp(legs[0].distance) === 0)) {
    const count = legs.length
    const times = legs.map(leg => scaledQuantity(q(1).div(leg.speed), 'd'))
    const perLeg = legs.reduce((sum,leg) => sum.add(q(1).div(leg.speed)),q(0))
    const totalTime = scaledQuantity(perLeg, 'd')
    const inverse = q(1).div(perLeg)
    const factor = inverse.denominator === 1n ? inverse.toString() : '(' + inverse + ')'
    const rows = legs.map(({speed}, i) => ({
      label:travelLegLabel(i + 1), values:[format(speed), 'd', times[i]],
    }))
    steps.push({title:tr('Равные участки','Equal legs'),body:tr('Обозначим длину одного участка через d. Таких участков {{0}}, значит, весь путь равен {{0}}d.',
      'Let d be the length of one leg. There are {{0}} equal legs, so the total distance is {{0}}d.',count)})
    steps.push({
      title:tr('Время в пути','Travel time'),
      body:tr('Делим длину каждого участка на его скорость и складываем длительности.',
        'Divide the length of each leg by its speed and add the durations.'),
      model:travelModel([...rows,{label:tr('Итого', 'Total'), values:['—', String(count) + 'd', totalTime], total:true}],
        rateUnit, lengthUnit, period, rowHeading),
    })
    steps.push({
      title:tr('Средняя скорость','Average speed'),
      body:tr('Из таблицы получаем общее время t = {{0}} = {{1}}. Делим весь путь {{2}}d на {{1}}. Сокращаем d и получаем {{2}} × {{3}} = {{4}}.',
        'From the table the total time is t = {{0}} = {{1}}. Divide the total distance {{2}}d by {{1}}. Cancel d to get {{2}} × {{3}} = {{4}}.',
        times.join(' + '),totalTime,count,factor,result.answer),
    })
  } else if (distanceLegs) {
    const shares = legs.map(({distance, speed}) => ({share:distance.div(total), speed}))
    const times = shares.map(({share, speed}) => scaledQuantity(share.div(speed), 'S'))
    const timePerUnit = elapsed.div(total)
    const totalTime = scaledQuantity(timePerUnit, 'S')
    const rows = shares.map(({share, speed}, i) => ({
      label:travelLegLabel(i + 1),
      values:[format(speed), scaledQuantity(share, 'S'), times[i]],
    }))
    steps.push({
      title:tr('Путь и время по участкам', 'Distance and time by leg'),
      body:tr('Пусть S — весь путь. Запишем длину каждого участка как долю S и разделим её на скорость.',
        'Let S be the total distance. Write each leg length as a fraction of S and divide by its speed.'),
      model:travelModel([...rows,{label:tr('Итого','Total'), values:['—','S',totalTime], total:true}],
        rateUnit, lengthUnit, period, rowHeading),
    })
    steps.push({title:tr('Делим путь на суммарное время', 'Divide the total distance by the total time'), body:tr('Из таблицы получаем общее время t = {{0}} = {{1}}. Делим весь путь S на {{1}}. После сокращения S средняя скорость равна 1 ÷ ({{2}}) = {{3}}.',
      'From the table the total time is t = {{0}} = {{1}}. Divide the total distance S by {{1}}. After cancelling S the average speed is 1 ÷ ({{2}}) = {{3}}.',
      times.join(' + '),totalTime,timePerUnit.toString(),result.answer)})
  } else if (timeLegs) {
    steps.push({title:tr('Выбираем время поездки для расчёта','Choose a journey time for the calculation'),body:tr('Если увеличить длительность поездки, сохранив доли времени и скорости, во столько же раз возрастёт весь путь. Средняя скорость останется прежней. Для расчёта возьмём поездку длительностью 1 {{0}}.',
      'Scaling the length of the trip in time, with the same time shares and speeds, scales the distance by the same factor. The average speed stays the same. Use a journey lasting 1 {{0}}.',period)})
    let movingLegs = 0
    const rows = legs.map(({time, speed}) => {
      const share = time.div(elapsed)
      const stopped = speed.cmp(0) === 0
      return {
        label:stopped ? tr('Остановка', 'Stop') : travelLegLabel(++movingLegs),
        values:[format(speed), stopped ? '0' : format(speed) + ' × ' + format(share) + ' = ' + format(speed.mul(share)), format(share)],
      }
    })
    steps.push({
      title:tr('Путь по участкам', 'Distance by leg'),
      body:tr('За условную поездку длительность каждого участка равна его доле от 1 {{0}}. Умножим её на скорость.',
        'In the scaled journey each leg lasts its share of 1 {{0}}. Multiply that duration by the speed.',period),
      model:travelModel([...rows,{label:tr('Итого','Total'), values:['—',format(total.div(elapsed)),'1'], total:true}],
        rateUnit, lengthUnit, period, rowHeading),
    })
    const sum = legs.map(({time,speed})=>format(speed.mul(time.div(elapsed)))).join(' + ')
    steps.push({title:tr('Путь за это время','Distance in that time'),body:tr('За 1 {{0}} пройдено {{1}} = {{2}} {{3}}. Делим этот путь на 1 {{0}}. Средняя скорость равна {{4}}.',
      'The distance covered in 1 {{0}} is {{1}} = {{2}} {{3}}. Divide that distance by 1 {{0}}. The average speed is {{4}}.',period,sum,format(total.div(elapsed)),lengthUnit,result.answer)})
  } else {
    steps.push({title:tr('Выбираем масштаб для расчёта', 'Choose a scale for the calculation'), body:tr('Длины и длительности пропорциональны величине «{{0}}». При увеличении этой величины в одно и то же число раз возрастают путь и время. Их отношение сохраняется. Рассчитаем его для условного значения 1 {{1}}.',
      'Both distances and times are proportional to “{{0}}”. Multiplying this quantity by a factor multiplies the total distance and time by that same factor, so their ratio stays constant. Calculate the ratio with the quantity set to 1 {{1}}.',
      scale.label, unitName(scale.unit))})
    steps.push(...result.steps.map(({title, body, model}) => ({
      title, body,
      ...(model && {model:{...model, rows:model.rows.map(({label, values, total}) => ({label, values, total}))}}),
    })))
  }
  return {status:'solved', answerKey:result.answerKey, answer:result.answer, steps}
}
