import { minutesPerPeriod, riverCurrent, type Scalar } from '../domain/model'
import { q } from '../domain/rational'
import { displayUnit, sceneUnits } from '../domain/units'
import { tr } from '../i18n/messages'
import { eventEquation } from './eventEquations'
import { format, reader, unitName, type Problem, type Solution, type Step } from './facts'
import { divisionText, expressionText } from './notation'
import { polynomialRoots } from './polynomial'
import { riverLegLabel, riverModel } from './riverModel'
import { modelTable } from './modelTable'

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
  const durationUnit = period === 60 ? 'h' : 'min'
  const timeUnit = unitName(durationUnit)
  const clock = (value: typeof departed) => format(value.div(shownPeriod))
  const rateUnit = unitName(units.rate)
  const show = (scalar: Scalar) => expressionText(scalar, problem, unknown.id)
  const [towards, back] = equation.towardMark
  const row = (downstream: boolean, rate: Scalar) => ({
    label:riverLegLabel(downstream),
    values:[show(rate),format(distance),show({op:'div',left:distance.toString(),right:rate})],
  })
  const symbol = roots.symbol
  const numerator = distance.mul(speed).mul(2)
  const combinedNumerator = format(numerator)
  const combinedTime = (combinedNumerator.includes('/') ? '(' + combinedNumerator + ')' : combinedNumerator) +
    '/(' + format(speed.mul(speed)) + ' − ' + symbol + '²)'
  const square = findsCurrent && roots.square ? tr(
    '\nС общим знаменателем получаем {{0}} = {{1}}. Умножаем обе части на знаменатель и делим на {{1}}. Получаем {{2}} − {{3}}² = {{4}}, откуда {{3}}² = {{5}}.',
    '\nWith a common denominator we get {{0}} = {{1}}. Multiply both sides by the denominator and divide by {{1}} to get {{2}} − {{3}}² = {{4}}, so {{3}}² = {{5}}.',
    combinedTime,show(equation.right),format(speed.mul(speed)),symbol,format(numerator.div(moving.div(period))),format(roots.square)) : ''
  const range = findsSpeed ? symbol + ' > ' + format(current) : '0 ≤ ' + symbol + ' < ' + format(speed)
  const solutions = roots.roots.map(root => format(root).replace(/^-/, '−')).join(tr(' и ', ' and '))
  const conversion = period === shownPeriod ? '' : tr(', или {{0}} {{1}}', ', or {{0}} {{1}}', format(moving.div(period)),timeUnit)
  const established = result.steps.find(step => step.established?.parameterId === unknown.id)?.established
  const sailingTime = (rate: typeof speed, minutes: typeof departed) =>
    divisionText(distance,rate) + ' = ' + format(minutes.div(period)) + ' ' + timeUnit +
    (shownPeriod === period ? '' : ' = ' + clock(minutes) + ' ' + clockUnit)
  const check = modelTable(tr('Длительности после подстановки','Durations after substitution'), [tr('Время этапа','Time for the leg')], [
    {label:tr('Путь туда','Outward leg'),values:[sailingTime(going,outwardMinutes)],moment:dockMoment},
    {label:tr('Стоянка','Stop'),values:[clock(stopped) + ' ' + clockUnit],moment:restartMoment},
    {label:tr('Обратный путь','Return leg'),values:[sailingTime(returning,inwardMinutes)],moment:arrivalMoment},
  ],tr('Этап рейса','Leg of the voyage'))
  const totalCheck = tr('С учётом стоянки весь рейс занимает {{0}} + {{1}} + {{2}} = {{3}} {{4}}, как в условии.',
    'Including the stop, the whole voyage takes {{0}} + {{1}} + {{2}} = {{3}} {{4}}, as stated.',
    clock(outwardMinutes),clock(stopped),clock(inwardMinutes),clock(total),clockUnit)
  const steps: Step[] = [
    {title:tr('Отделяем стоянку от времени движения','Separate the stop from the time under way'), methodKey:'stopped-voyage:time-under-way',
      body:tr('Весь рейс занял {{0}} {{3}}. Вычитаем {{1}} {{3}} стоянки. На движение ушло {{0}} − {{1}} = {{2}} {{3}}{{4}}.',
        'The entire voyage took {{0}} {{3}}. Subtract the {{1}} {{3}} stop to get {{0}} − {{1}} = {{2}} {{3}}{{4}} under way.',
        clock(total),clock(stopped),clock(moving),clockUnit,conversion)},
    {title:tr('Складываем время двух участков','Add the travel times for the two legs'), methodKey:'stopped-voyage:equation',
      body:(findsSpeed ? tr('Пусть {{0}} — собственная скорость судна в {{1}}. ', 'Let {{0}} be the vessel’s still-water speed in {{1}}. ',symbol,rateUnit)
        : tr('Пусть {{0}} — скорость течения в {{1}}. ', 'Let {{0}} be the current speed in {{1}}. ',symbol,rateUnit)) +
        tr('По течению прибавляем скорость воды, против течения вычитаем. Длительность перехода находим делением пути на скорость относительно берега.',
          'Add the current speed downstream and subtract it upstream. Find each moving leg’s duration by dividing distance by shore speed.'),
      model:riverModel(units.rate,units.quantity,durationUnit,[
        row(withCurrent,towards),
        {label:tr('Стоянка','Stop'),values:['0','0',format(stopped.div(period))]},
        row(!withCurrent,back),
      ],tr('Сумма длительностей переходов равна времени движения.',
        'The durations of the two moving legs add up to the total time under way.') +
        '\n' + show(equation.left) + ' = ' + show(equation.right) + '.' + square)},
    {title:tr('Выбираем допустимую скорость','Choose the feasible speed'), methodKey:'stopped-voyage:feasible-root:' + (findsSpeed ? 'speed' : 'current'),
      ...(established && {established}),
      body:(findsSpeed ? tr('Судно может идти против течения, если его собственная скорость больше скорости течения. Поэтому {{0}}. ',
        'To travel upstream, the vessel’s still-water speed must exceed the current speed, so {{0}}. ',range)
        : tr('В заданном направлении скорость течения неотрицательна. Чтобы судно могло пройти участок против течения, должно выполняться {{0}}. ',
          'The current speed is nonnegative in the stated direction. To complete the upstream leg, the vessel needs {{0}}. ',range)) +
        (roots.roots.length === 1 ? tr('Этому условию подходит корень {{0}} {{1}}.', 'The root {{0}} {{1}} satisfies this condition.',format(admissible[0]),rateUnit)
          : tr('Из корней {{0}} этому условию подходит только {{1}} {{2}}.',
            'Of the roots {{0}}, only {{1}} {{2}} satisfies this condition.',solutions,format(admissible[0]),rateUnit))},
    {title:tr('Проверяем длительность рейса','Check the duration of the voyage'),methodKey:'stopped-voyage:check-total',
      body:tr('С найденным значением скорость относительно берега составляет {{0}} {{2}} на пути туда и {{1}} {{2}} на обратном пути.',
        'With the value we found, the shore speeds are {{0}} {{2}} on the outward trip and {{1}} {{2}} on the return.',format(going),format(returning),rateUnit),
      model:check && {...check,followup:totalCheck,timelineCues:true}},
  ]
  const equationSteps: Step[] | undefined = square ? undefined : [{title:tr('Находим корни','Find the roots'),
    body:tr('Умножаем обе части на общий знаменатель. ', 'Multiply both sides by the common denominator. ') + (roots.clearing ?? '') + roots.explanation}]
  return {steps,equationSteps}
}
