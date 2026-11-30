import { actorProseName } from '../content/actorProseName'
import { minutesPerPeriod, riverCurrent, type Scalar } from '../domain/model'
import { q } from '../domain/rational'
import { displayUnit, sceneUnits } from '../domain/units'
import { tr } from '../i18n/messages'
import { eventEquation } from './eventEquations'
import { format, reader, unitName, type Problem, type Solution, type Step } from './facts'
import { divisionText, expressionText } from './notation'
import { polynomialRoots } from './polynomial'

/** Explain one observed round trip with a stop after its ordinary proof has
 * verified the root and the three scene events of the voyage. */
export function stoppedVoyageProof(problem: Problem, result: Extract<Solution, {status:'solved'}>) {
  const {scene, question, eventFacts} = problem
  if (scene.environment !== 'river' || question.kind !== 'parameter' || eventFacts?.length !== 1 ||
      problem.relations?.length || problem.observations?.length || result.steps.some(step => step.provenCase)) return
  const [fact] = eventFacts
  if (fact.kind !== 'elapsed') return
  const [unknown, ...otherUnknowns] = problem.parameters.filter(p => p.value === undefined)
  if (!unknown || unknown.id !== question.paramId || otherUnknowns.length) return
  const vessel = scene.actors.find(actor => actor.stages[0]?.id === fact.fromStageId && actor.stages[3]?.id === fact.toStageId)
  if (!vessel || vessel.glyph !== 'boat' || vessel.stages.length !== 4) return
  const [departure, dock, restart, arrival] = vessel.stages
  if (departure.start.kind !== 'time' || departure.docked || departure.graph ||
      dock.start.kind !== 'reaches' || dock.start.actorId !== vessel.id || !dock.docked || dock.graph ||
      restart.start.kind !== 'afterPrevious' || restart.docked || restart.graph ||
      arrival.start.kind !== 'reaches' || arrival.start.actorId !== vessel.id) return
  const dockId = dock.start.markId, homeId = arrival.start.markId
  const stopMark = scene.landmarks.find(mark => mark.id === dockId)
  const homeMark = scene.landmarks.find(mark => mark.id === homeId)
  if (!stopMark || !homeMark) return
  const units = sceneUnits(scene), read = reader(problem)
  const initial = read(vessel.initial, units.quantity).exact()
  const delta = read(stopMark.at, units.quantity).exact().sub(initial)
  const direction = delta.cmp(0)
  if (!direction || read(homeMark.at, units.quantity).exact().cmp(initial) !== 0) return
  const outbound = read(departure.rate, units.rate)
  if (outbound.plus(read(restart.rate, units.rate)).exact().cmp(0) !== 0) return
  const own = outbound.times(q(direction))
  const flow = read(riverCurrent(scene,vessel), units.rate).times(q(direction))
  const currentFactor = flow.terms.get(unknown.id)
  const findsSpeed = own.terms.size === 1 && own.terms.get(unknown.id)?.cmp(1) === 0 &&
    own.constant.cmp(0) === 0 && flow.terms.size === 0 && flow.constant.cmp(0) !== 0
  const findsCurrent = own.terms.size === 0 && own.constant.cmp(0) > 0 &&
    flow.terms.size === 1 && currentFactor?.abs().cmp(1) === 0 && flow.constant.cmp(0) === 0 &&
    unknown.domain?.min !== undefined && q(unknown.domain.min).cmp(0) >= 0
  if (!findsSpeed && !findsCurrent) return
  const withCurrent = (findsSpeed ? flow.constant.cmp(0) : currentFactor!.cmp(0)) > 0

  const departed = read(departure.start.minutes, units.time).exact()
  const stopped = read(restart.start.minutes, units.time).exact()
  const total = read(fact.minutes, units.time).exact()
  const moving = total.sub(stopped)
  if (stopped.cmp(0) <= 0 || moving.cmp(0) <= 0) return
  const equation = eventEquation(problem, fact)
  const roots = polynomialRoots(problem, equation.left, equation.right)
  if (roots?.id !== unknown.id || equation.towardMark.length !== 2) return
  const speed = findsSpeed ? q(result.answerKey) : own.constant
  const current = findsSpeed ? flow.constant.abs() : q(result.answerKey)
  const admissible = roots.roots.filter(value => findsSpeed ? value.cmp(current) > 0 : value.cmp(0) >= 0 && value.cmp(speed) < 0)
  if (admissible.length !== 1 || admissible[0].cmp(result.answerKey) !== 0) return
  const downstream = speed.add(current), upstream = speed.sub(current)
  const going = withCurrent ? downstream : upstream, returning = withCurrent ? upstream : downstream
  const period = minutesPerPeriod(scene.period), distance = delta.abs()
  const outwardMinutes = distance.div(going).mul(period), inwardMinutes = distance.div(returning).mul(period)
  if (outwardMinutes.add(inwardMinutes).cmp(moving) !== 0) return
  const stoppedAt = departed.add(outwardMinutes), restartedAt = stoppedAt.add(stopped), arrivedAt = departed.add(total)
  const cue = (time: typeof departed, markId?:string) =>
    result.steps.find(step => step.moment && step.moment.markId === markId && q(step.moment.minutes).cmp(time) === 0)?.moment
  const dockMoment = cue(stoppedAt, dockId), restartMoment = cue(restartedAt), arrivalMoment = cue(arrivedAt, homeId)
  if (!dockMoment || !restartMoment || !arrivalMoment) return

  const timeId = typeof fact.minutes !== 'string' && 'param' in fact.minutes ? fact.minutes.param : undefined
  const timeSource = problem.parameters.find(p => p.id === timeId)
  const shownPeriod = timeSource && displayUnit(timeSource.unit,'en') === 'h' ? 60 : 1
  const clockUnit = unitName(shownPeriod === 60 ? 'h' : 'min')
  const timeUnit = unitName(period === 60 ? 'h' : 'min')
  const clock = (value: typeof departed) => format(value.div(shownPeriod))
  const rateUnit = unitName(units.rate), distanceUnit = unitName(units.quantity)
  const show = (scalar: Scalar) => expressionText(scalar, problem, unknown.id)
  const [towards, back] = equation.towardMark.map(show)
  const downstreamRate = withCurrent ? towards : back, upstreamRate = withCurrent ? back : towards
  const symbol = roots.symbol
  const combinedNumerator = format(distance.mul(speed).mul(2))
  const combinedTime = (combinedNumerator.includes('/') ? '(' + combinedNumerator + ')' : combinedNumerator) +
    '/(' + format(speed.mul(speed)) + ' − ' + symbol + '²)'
  const square = findsCurrent && roots.square ? tr('\nС общим знаменателем получаем {{0}} = {{1}}. Отсюда {{2}}² = {{3}}.',
    '\nWith a common denominator, {{0}} = {{1}}. This gives {{2}}² = {{3}}.',
    combinedTime,show(equation.right),symbol,format(roots.square)) : ''
  const range = findsSpeed ? symbol + ' > ' + format(current) : '0 ≤ ' + symbol + ' < ' + format(speed)
  const solutions = roots.roots.map(root => format(root).replace(/^-/, '−')).join(tr(' и ', ' and '))
  const conversion = period === shownPeriod ? '' : tr(', или {{0}} {{1}}', ', or {{0}} {{1}}', format(moving.div(period)),timeUnit)
  const established = result.steps.find(step => step.established?.parameterId === unknown.id)?.established
  const downstreamName = tr('по течению','downstream'), upstreamName = tr('против течения','upstream')
  const steps: Step[] = [
    {title:tr('Отделяем стоянку от времени движения','Separate the stop from the time under way'), methodKey:'stopped-voyage:time-under-way',
      body:tr('Весь рейс занял {{0}} {{3}}. Вычитаем {{1}} {{3}} стоянки. На движение ушло {{0}} − {{1}} = {{2}} {{3}}{{4}}.',
        'The entire voyage took {{0}} {{3}}. Subtract the {{1}} {{3}} stop to get {{0}} − {{1}} = {{2}} {{3}}{{4}} under way.',
        clock(total),clock(stopped),clock(moving),clockUnit,conversion)},
    {title:tr('Складываем время двух участков','Add the travel times for the two legs'), methodKey:'stopped-voyage:equation',
      body:(findsSpeed ? tr('Пусть {{0}} — собственная скорость судна в {{1}}. ', 'Let {{0}} be the vessel’s still-water speed in {{1}}. ',symbol,rateUnit)
        : tr('Пусть {{0}} — скорость течения в {{1}}. ', 'Let {{0}} be the current speed in {{1}}. ',symbol,rateUnit)) +
        tr('По течению прибавляем скорость воды, против течения вычитаем. Относительно берега получаем {{0}} и {{1}} {{4}}. Делим {{2}} {{3}} на каждую скорость и складываем времена.',
          'Add the current speed downstream and subtract it upstream. The shore speeds are {{0}} and {{1}} {{4}}. Divide {{2}} {{3}} by each speed and add the times.',
          downstreamRate,upstreamRate,format(distance),distanceUnit,rateUnit) +
        '\n' + show(equation.left) + ' = ' + show(equation.right) + '.' + square},
    {title:tr('Выбираем допустимую скорость','Choose the feasible speed'), methodKey:'stopped-voyage:feasible-root:' + (findsSpeed ? 'speed' : 'current'),
      ...(established && {established}),
      body:(findsSpeed ? tr('Судно может идти против течения, если его собственная скорость больше скорости течения. Поэтому {{0}}. ',
        'To travel upstream, the vessel’s still-water speed must exceed the current speed, so {{0}}. ',range)
        : tr('В заданном направлении скорость течения неотрицательна. Чтобы судно могло пройти участок против течения, должно выполняться {{0}}. ',
          'The current speed is nonnegative in the stated direction. To complete the upstream leg, the vessel needs {{0}}. ',range)) +
        (roots.roots.length === 1 ? tr('Этому условию подходит корень {{0}} {{1}}.', 'The root {{0}} {{1}} satisfies this condition.',format(admissible[0]),rateUnit)
          : tr('Из корней {{0}} этому условию подходит только {{1}} {{2}}.',
            'Of the roots {{0}}, only {{1}} {{2}} satisfies this condition.',solutions,format(admissible[0]),rateUnit))},
    {title:tr('Прибытие к отметке «{{0}}»','Arrival at {{0}}',stopMark.label), methodKey:'stopped-voyage:stop-arrival', moment:dockMoment,
      body:tr('{{0}} идёт {{1}} со скоростью {{2}} {{3}}. На первый участок уходит {{4}} = {{5}} {{6}}.',
        '{{0}} travels {{1}} at {{2}} {{3}}. The first leg takes {{4}} = {{5}} {{6}}.',
        actorProseName(vessel,'start'),withCurrent ? downstreamName : upstreamName,format(going),rateUnit,
        divisionText(distance,going),format(outwardMinutes.div(period)),timeUnit)},
    {title:tr('Конец стоянки','End of the stop'), methodKey:'stopped-voyage:stop-end', moment:restartMoment,
      body:tr('Прибавляем {{0}} {{3}} стоянки. От отправления до начала обратного пути проходит {{1}} + {{0}} = {{2}} {{3}}.',
        'Add the {{0}} {{3}} stop. From the first departure to the start of the return leg, {{1}} + {{0}} = {{2}} {{3}} elapse.',
        clock(stopped),clock(outwardMinutes),clock(outwardMinutes.add(stopped)),clockUnit)},
    {title:tr('Сверяем время возвращения','Check the total time at the return'), methodKey:'stopped-voyage:check-total', moment:arrivalMoment,
      body:tr('На обратный путь при скорости {{0}} {{1}} уходит {{2}} = {{3}} {{4}}. С учётом стоянки весь рейс занимает {{5}} + {{6}} + {{7}} = {{8}} {{9}}, как в условии.',
        'The return leg at {{0}} {{1}} takes {{2}} = {{3}} {{4}}. Including the stop, the whole trip takes {{5}} + {{6}} + {{7}} = {{8}} {{9}}, as stated.',
        format(returning),rateUnit,divisionText(distance,returning),format(inwardMinutes.div(period)),timeUnit,
        clock(outwardMinutes),clock(stopped),clock(inwardMinutes),clock(total),clockUnit)},
  ]
  const equationSteps: Step[] = [{title:tr('Находим корни','Find the roots'),
    body:tr('Умножаем обе части на общий знаменатель. ', 'Multiply both sides by the common denominator. ') + (roots.clearing ?? '') + roots.explanation}]
  return {steps,equationSteps}
}
