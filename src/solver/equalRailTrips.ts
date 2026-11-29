import { parameterIds, type Actor } from '../domain/model'
import { q } from '../domain/rational'
import { sceneUnits, unitConversion } from '../domain/units'
import { tr } from '../i18n/messages'
import { format, reader, unitName, type Problem, type Solution, type Step } from './facts'

function trip(problem:Problem,actor:Actor) {
  const [departure,arrival] = actor.stages
  if (actor.stages.length !== 2 || departure.start.kind !== 'time' || departure.graph ||
    arrival.start.kind !== 'reaches' || arrival.start.actorId !== actor.id) return
  const markId = arrival.start.markId
  const mark = problem.scene.landmarks.find(m => m.id === markId)
  if (!mark) return
  const read = reader(problem), units = sceneUnits(problem.scene)
  const distance = read(mark.at,units.quantity).minus(read(actor.initial,units.quantity)).exact().mul(unitConversion(units.quantity,'km')!)
  if (!distance.cmp(0)) return
  const speed = read(departure.rate,units.rate).times(unitConversion(units.rate,'km/h')!.mul(distance.cmp(0)))
  return {name:actor.name, end:arrival.id, distance:distance.abs(), direction:distance.cmp(0), speed, markId,
    departure:read(departure.start.minutes,'min').exact()}
}

/** Equal distances let us subtract the travel times. A later departure and a
 * measured difference in arrival times belong to different sides of that calculation. */
export function equalRailTrips(problem:Problem,result:Solution): Step[] | undefined {
  const {scene,question} = problem
  if (result.status !== 'solved' || scene.environment !== 'rail' || question.kind !== 'parameter' || scene.actors.length !== 2 ||
    scene.actors.some(a => a.glyph !== 'train') || problem.eventFacts?.length !== 1) return
  const fact = problem.eventFacts[0]
  const legs = scene.actors.map(a => trip(problem,a))
  if (fact.kind !== 'elapsed') return
  const from = legs.find(leg => leg?.end === fact.fromStageId), to = legs.find(leg => leg?.end === fact.toStageId)
  if (!from || !to || from === to || from.distance.cmp(to.distance)) return
  const read = reader(problem), signedDifference = to.speed.minus(from.speed).exact()
  if (!signedDifference.cmp(0)) return
  const [slow,fast] = signedDifference.cmp(0) > 0 ? [from,to] : [to,from]
  const difference = signedDifference.abs()
  const arrivalGap = read(fact.minutes,'min').exact()
  const departureGap = fast.departure.sub(slow.departure)
  const gap = arrivalGap.mul(to === slow ? 1 : -1).add(departureGap)
  if (gap.cmp(0) <= 0) return
  const sameDepartures = departureGap.cmp(0) === 0
  const midpoint = slow.markId === fast.markId && slow.direction !== fast.direction && !arrivalGap.cmp(0)
  if (!sameDepartures && !midpoint) return
  const asked = read({param:question.paramId},'km/h')
  const isSlow = slow.speed.minus(asked), isFast = fast.speed.minus(asked)
  const asksSlow = !isSlow.terms.size && !isSlow.constant.cmp(0)
  if (!asksSlow && (isFast.terms.size || isFast.constant.cmp(0))) return
  const param = problem.parameters.find(p => p.id === question.paramId)!
  const answer = q(result.answerKey).mul(unitConversion(param.unit,'km/h')!)
  const lower = asksSlow ? answer : answer.sub(difference), higher = lower.add(difference)
  const distance = slow.distance, hours = gap.div(60), product = distance.mul(difference).div(hours)
  // The positive square root is unique. Verify its witness against the two givens.
  if (lower.cmp(0) <= 0 || lower.mul(higher).cmp(product)) return
  const km = unitName('km'), h = unitName('h'), min = unitName('min'), kmh = unitName('km/h')
  const slowTime = distance.div(lower), fastTime = distance.div(higher)
  const half = difference.div(2), mean = lower.add(half), square = product.add(half.mul(half))
  const arrival = to.departure.add((to === slow ? slowTime : fastTime).mul(60))
  const moment = result.steps.find(s => s.moment?.minutes === arrival.toString() && s.moment?.markId === to.markId)?.moment
  const premise = midpoint
    ? tr('Встреча произошла посередине. Каждый поезд прошёл {{0}} ÷ 2 = {{1}} {{2}}. {{3}} отправился раньше, поэтому находился в пути на {{4}} {{5}} дольше.',
      'The trains met halfway. Each travelled {{0}} ÷ 2 = {{1}} {{2}}. “{{3}}” left earlier and was therefore travelling {{4}} {{5}} longer.',
      format(distance.mul(2)),format(distance),km,slow.name,format(gap),min)
    : tr('Оба поезда прошли по {{0}} {{1}}. Если считать от отправления, разность времени в пути у поездов «{{2}}» и «{{5}}» равна {{3}} {{4}}.',
      'Each train covered {{0}} {{1}}. Measured from departure, “{{2}}” took {{3}} {{4}} longer than “{{5}}”.',
      format(distance),km,slow.name,format(gap),min,fast.name)
  const rateInputs = scene.actors.flatMap(a => parameterIds(a.stages[0].rate))
  const speeds = problem.parameters.find(p => {
    const conversion = unitConversion(p.unit,'km/h')
    return rateInputs.includes(p.id) && p.value && conversion && conversion.cmp(1) !== 0 &&
      p.value.mul(conversion).cmp(difference) === 0
  })
  const converted = speeds?.value ? tr(' Разность скоростей равна {{0}} {{1}} = {{2}} {{3}}.',
    ' The speed difference is {{0}} {{1}} = {{2}} {{3}}.',format(speeds.value),unitName(speeds.unit),format(difference),kmh) : ''
  return [
    {title:tr('Сравним время в пути', 'Compare the travel times'), body:premise + ' ' + format(gap) + ' ' + min + ' = ' + format(hours) + ' ' + h + '.' + converted},
    {title:tr('Запишем время через скорость', 'Express travel time in terms of speed'), body:
      tr('Пусть x — скорость более медленного поезда в {{0}}. Тогда скорость быстрого равна x + {{1}}. Делим путь на скорость. Разность времён в часах равна {{2}}/x − {{2}}/(x + {{1}}) = {{3}}.',
        'Let x be the slower speed in {{0}}. The faster speed is x + {{1}}. Divide the distance by each speed. The difference in hours gives {{2}}/x − {{2}}/(x + {{1}}) = {{3}}.',
        kmh,format(difference),format(distance),format(hours))},
    {title:tr('Найдём обе скорости', 'Find both speeds'), body:
      tr('Умножим уравнение на x(x + {{0}}). Получим x² + {{0}}x = {{1}} × {{0}} ÷ {{2}} = {{3}}. Чтобы получить квадрат суммы, прибавим {{4}}² к обеим частям. Получим (x + {{4}})² = {{5}}. Скорость положительна, поэтому x + {{4}} = √{{5}} = {{6}}. Медленный поезд идёт со скоростью {{6}} − {{4}} = {{7}} {{9}}, быстрый — {{7}} + {{0}} = {{8}} {{9}}.',
        'Multiply by x(x + {{0}}). This gives x² + {{0}}x = {{1}} × {{0}} ÷ {{2}} = {{3}}. Complete the square by adding {{4}}² to both sides. Then (x + {{4}})² = {{5}}. Since x is positive, x + {{4}} = √{{5}} = {{6}}. The slower speed is {{6}} − {{4}} = {{7}} {{9}}, and the faster speed is {{7}} + {{0}} = {{8}} {{9}}.',
        format(difference),format(distance),format(hours),format(product),format(half),format(square),format(mean),format(lower),format(higher),kmh)},
    {title:tr('Проверим время поездки', 'Check the travel times'), moment, body:
      tr('Медленному поезду нужно {{0}} ÷ {{1}} = {{2}} {{3}}, быстрому — {{0}} ÷ {{4}} = {{5}} {{3}}. Разность {{2}} − {{5}} = {{6}} {{3}} согласуется с условием. Искомая скорость равна {{7}}.',
        'The slower train takes {{0}} ÷ {{1}} = {{2}} {{3}}. The faster takes {{0}} ÷ {{4}} = {{5}} {{3}}. The difference, {{2}} − {{5}} = {{6}} {{3}}, matches the given times. The requested speed is {{7}}.',
        format(distance),format(lower),format(slowTime),h,format(higher),format(fastTime),format(hours),result.answer)},
  ]
}
