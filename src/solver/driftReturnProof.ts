import { actorProseName } from '../content/actorProseName'
import { differentRouteTrials } from '../domain/routeTrials'
import { minutesPerPeriod, riverCurrent, type Scalar } from '../domain/model'
import { q } from '../domain/rational'
import { sceneUnits } from '../domain/units'
import { tr } from '../i18n/messages'
import { eventEquation } from './eventEquations'
import { format, reader, unitName, type Problem, type Solution, type Step } from './facts'
import { divisionText, expressionText } from './notation'
import { factoredQuadratic, polynomialRoots } from './polynomial'
import { riverLegLabel, riverModel } from './riverModel'

/** A single drift observation can determine the sailing time of a return
 * voyage. Keep the ordinary proof when other premises or branches are needed. */
export function driftReturnProof(problem: Problem, result: Extract<Solution, {status:'solved'}>) {
  const {scene, question, eventFacts} = problem
  if (scene.environment !== 'river' || question.kind !== 'parameter' || eventFacts?.length !== 1 ||
      scene.actors.length !== 2 || problem.relations?.length || problem.observations?.length ||
      result.steps.some(step => step.provenCase)) return
  const [fact] = eventFacts
  if (fact.kind !== 'distanceAtStage') return
  const [parameter, ...otherUnknowns] = problem.parameters.filter(p => p.value === undefined)
  if (!parameter || parameter.id !== question.paramId || otherUnknowns.length) return
  const drifting = scene.actors.find(actor => actor.id === fact.actorId)
  const vessel = scene.actors.find(actor => actor.stages[2]?.id === fact.stageId)
  if (!drifting || drifting.glyph !== 'raft' || drifting.stages.length !== 1 ||
      !vessel || vessel.glyph !== 'boat' || vessel.stages.length !== 3 || differentRouteTrials(scene, vessel.id, drifting.id)) return
  const [release] = drifting.stages
  const [departure, turn, arrival] = vessel.stages
  if (release.start.kind !== 'time' || release.graph || release.docked ||
      departure.start.kind !== 'time' || departure.graph || departure.docked || turn.graph || turn.docked ||
      turn.start.kind !== 'reaches' || turn.start.actorId !== vessel.id ||
      arrival.start.kind !== 'reaches' || arrival.start.actorId !== vessel.id) return
  const turnaroundId = turn.start.markId, homeId = arrival.start.markId
  const turnaround = scene.landmarks.find(mark => mark.id === turnaroundId)
  const home = scene.landmarks.find(mark => mark.id === homeId)
  if (!turnaround || !home) return
  const units = sceneUnits(scene)
  const read = reader(problem)
  const initial = read(vessel.initial, units.quantity).exact()
  const delta = read(turnaround.at, units.quantity).exact().sub(initial)
  const direction = delta.cmp(0)
  const current = read(riverCurrent(scene,vessel), units.rate).exact()
  if (!direction || current.cmp(0) !== direction || read(home.at, units.quantity).exact().cmp(initial) !== 0 ||
      current.cmp(read(riverCurrent(scene,drifting), units.rate).exact()) !== 0 || read(release.rate, units.rate).exact().cmp(0) !== 0) return
  const outward = read(departure.rate, units.rate)
  const inward = read(turn.rate, units.rate)
  if (outward.constant.cmp(0) !== 0 || outward.terms.size !== 1 || outward.terms.get(parameter.id)?.cmp(direction) !== 0 ||
      inward.plus(outward).exact().cmp(0) !== 0) return

  const period = minutesPerPeriod(scene.period)
  const released = read(release.start.minutes, units.time).exact()
  const departed = read(departure.start.minutes, units.time).exact()
  const delay = departed.sub(released).div(period)
  const path = read(fact.distance, units.quantity).exact()
  const flow = current.abs(), distance = delta.abs()
  const driftTime = path.div(flow)
  const sailing = driftTime.sub(delay)
  if (path.cmp(0) <= 0 || sailing.cmp(0) <= 0) return

  const equation = eventEquation(problem, fact)
  const roots = polynomialRoots(problem, equation.left, equation.right)
  if (roots?.id !== parameter.id || roots.roots.length !== 2 || !roots.expandedEquation || equation.towardMark.length !== 2) return
  const [acceptable, rejected] = [...roots.roots].sort((a,b) => b.cmp(a))
  if (acceptable.cmp(result.answerKey) !== 0 || acceptable.cmp(flow) <= 0 || rejected.cmp(flow) > 0) return
  const down = acceptable.add(flow), up = acceptable.sub(flow)
  const downTime = distance.div(down), upTime = distance.div(up)
  if (downTime.add(upTime).cmp(sailing) !== 0) return
  const turnTime = departed.add(downTime.mul(period))
  const returnTime = turnTime.add(upTime.mul(period))
  const turnMoment = result.steps.find(step => step.moment?.markId === turnaroundId && q(step.moment.minutes).cmp(turnTime) === 0)?.moment
  const returnMoment = result.steps.find(step => step.moment?.markId === homeId && q(step.moment.minutes).cmp(returnTime) === 0)?.moment
  if (!turnMoment || !returnMoment) return

  const durationUnit = period === 60 ? 'h' : 'min'
  const timeUnit = unitName(durationUnit)
  const distanceUnit = unitName(units.quantity), rateUnit = unitName(units.rate)
  const show = (scalar: Scalar) => expressionText(scalar, problem, parameter.id)
  const symbol = roots.symbol
  const amount = format(acceptable), stream = format(flow)
  const raftName = actorProseName(drifting,'start'), boatName = actorProseName(vessel,'start')
  const delayText = delay.cmp(0) === 0
    ? tr(' Оба начинают движение одновременно, поэтому это и есть время рейса.',
      ' They start at the same time, so this is also the duration of the voyage.')
    : tr(' {{0}} отправляется на {{1}} {{2}} {{3}}, поэтому рейс занимает {{4}} {{5}} {{1}} = {{6}} {{2}}.',
      ' {{0}} sets off {{1}} {{2}} {{3}}, so the voyage takes {{4}} {{5}} {{1}} = {{6}} {{2}}.',
      boatName,format(delay.abs()),timeUnit,delay.cmp(0) > 0 ? tr('позже','later') : tr('раньше','earlier'),
      format(driftTime),delay.cmp(0) > 0 ? '−' : '+',format(sailing))
  const driftClock = format(downTime) + ' + ' + format(upTime) +
    (delay.cmp(0) === 0 ? '' : (delay.cmp(0) > 0 ? ' + ' : ' − ') + format(delay.abs()))
  const established = result.steps.find(step => step.established?.parameterId === parameter.id)?.established
  const steps: Step[] = [
    {title:tr('По дрейфу находим время рейса','Use the drift to find the travel time'), methodKey:'drift-return:travel-time:' + delay.cmp(0),
      body:tr('{{0}} движется со скоростью течения {{1}} {{2}}. Путь {{3}} {{4}} занял {{5}} = {{6}} {{7}}.',
        '{{0}} drifts with the current at {{1}} {{2}}. Covering {{3}} {{4}} took {{5}} = {{6}} {{7}}.',
        raftName,stream,rateUnit,format(path),distanceUnit,divisionText(path,flow),format(driftTime),timeUnit) + delayText},
    {title:tr('Складываем времена двух переходов','Add the times for the two legs'), methodKey:'drift-return:time-equation',
      body:tr('Пусть {{0}} — собственная скорость судна в {{1}}. По течению прибавляем скорость воды, против течения вычитаем. Делим путь на каждую скорость относительно берега.',
        'Let {{0}} be the vessel’s still-water speed in {{1}}. Add the current speed downstream and subtract it upstream. Divide the distance by each shore speed.',
        symbol,rateUnit),
      model:riverModel(units.rate,units.quantity,durationUnit,equation.towardMark.map((rate, i) => ({
        label:riverLegLabel(i === 0),
        values:[show(rate),format(distance),show({op:'div',left:distance.toString(),right:rate})],
      })),tr('Сумма двух длительностей равна времени рейса, которое нашли по движению плота.',
        'The two durations add up to the travel time found from the raft’s drift.') +
        '\n' + show(equation.left) + ' = ' + show(equation.right) + '.')},
    {title:tr('Решаем уравнение и выбираем скорость','Solve the equation and choose the speed'), methodKey:'drift-return:feasible-root', established,
      body:tr('Для возвращения против течения нужно {{0}} > {{1}}. Умножим уравнение на ({{0}} + {{1}})({{0}} − {{1}}) и разложим полученный многочлен на множители.\n{{5}}\nИз корней {{2}} и {{3}} подходит только {{2}} {{4}}.',
        'To travel back upstream, {{0}} must be greater than {{1}}. Multiply the equation by ({{0}} + {{1}})({{0}} − {{1}}) and factor the resulting polynomial.\n{{5}}\nOf the roots {{2}} and {{3}}, only {{2}} {{4}} fits.',
        symbol,stream,amount,format(rejected).replace(/^-/, '−'),rateUnit,
        roots.expandedEquation + '. ' + factoredQuadratic(roots) + '.')},
    {title:tr('Разворот у отметки «{{0}}»','Turning at {{0}}',turnaround.label), methodKey:'drift-return:turn', moment:turnMoment,
      body:tr('Со скоростью {{0}} + {{1}} = {{2}} {{3}} путь по течению занимает {{4}} = {{5}} {{6}}.',
        'At {{0}} + {{1}} = {{2}} {{3}}, the downstream leg takes {{4}} = {{5}} {{6}}.',
        amount,stream,format(down),rateUnit,divisionText(distance,down),format(downTime),timeUnit)},
    {title:tr('Проверяем путь к возвращению','Check the drift distance at the return'), methodKey:'drift-return:check-distance', moment:returnMoment,
      body:tr('Обратный путь со скоростью {{0}} − {{1}} = {{2}} {{3}} занимает {{4}} = {{5}} {{6}}. С начала дрейфа прошло {{7}} = {{8}} {{6}}. {{9}} проходит {{1}} × {{8}} = {{10}} {{11}}, как в условии.',
        'The upstream leg at {{0}} − {{1}} = {{2}} {{3}} takes {{4}} = {{5}} {{6}}. The drift has lasted {{7}} = {{8}} {{6}}. {{9}} has travelled {{1}} × {{8}} = {{10}} {{11}}, as stated.',
        amount,stream,format(up),rateUnit,divisionText(distance,up),format(upTime),timeUnit,driftClock,format(driftTime),
        raftName,format(path),distanceUnit)},
  ]
  const equationSteps: Step[] = [{title:tr('Находим корни','Find the roots'),
    body:tr('Умножаем обе части на общий знаменатель. ', 'Multiply both sides by the common denominator. ') + (roots.clearing ?? '') + roots.explanation}]
  return {steps,equationSteps}
}
