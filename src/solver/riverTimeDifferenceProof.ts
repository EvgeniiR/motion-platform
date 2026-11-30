import { minutesPerPeriod, riverCurrent, type Scalar } from '../domain/model'
import { q } from '../domain/rational'
import { sceneUnits } from '../domain/units'
import { tr } from '../i18n/messages'
import { eventEquation } from './eventEquations'
import { format, rawReader, reader, unitName, type Problem, type Solution, type Step } from './facts'
import { divisionText, expressionText } from './notation'
import { factoredQuadratic, polynomialRoots } from './polynomial'
import { riverLegLabel, riverModel } from './riverModel'

function fraction(term: Scalar) {
  return typeof term === 'object' && 'op' in term && term.op === 'div' ? term : undefined
}

/** The verified event equation already recognizes a passage whose elapsed
 * time is the other leg's travel time plus a disclosed offset. */
export function riverTimeDifferenceProof(problem: Problem, result: Extract<Solution,{status:'solved'}>) {
  const {scene, question, eventFacts} = problem
  if (scene.environment !== 'river' || question.kind !== 'parameter' || eventFacts?.length !== 1 ||
      problem.relations?.length || problem.observations?.length || result.steps.some(step => step.provenCase)) return
  const [fact] = eventFacts
  const [current, ...otherUnknowns] = problem.parameters.filter(parameter => parameter.value === undefined)
  if (fact.kind !== 'elapsed' || current?.id !== question.paramId || otherUnknowns.length ||
      current.domain?.min === undefined || q(current.domain.min).cmp(0) < 0) return
  const vessel = scene.actors.find(actor => actor.stages[0]?.id === fact.fromStageId && actor.stages[1]?.id === fact.toStageId)
  if (!vessel || vessel.glyph !== 'boat' || vessel.stages.length !== 3) return
  const [departure, turn] = vessel.stages
  if (departure.start.kind !== 'time' || departure.docked || departure.graph || turn.docked || turn.graph ||
      turn.start.kind !== 'reaches' || turn.start.actorId !== vessel.id) return
  const markId = turn.start.markId
  const units = sceneUnits(scene), quantity = reader(problem)
  const own = quantity(departure.rate, units.rate).exact()
  const flow = quantity(riverCurrent(scene, vessel), units.rate)
  if (own.cmp(0) === 0 || own.add(quantity(turn.rate, units.rate).exact()).cmp(0) !== 0 ||
      flow.constant.cmp(0) !== 0 || flow.terms.size !== 1 || flow.terms.get(current.id)?.cmp(-own.cmp(0)) !== 0) return

  const {left, right} = eventEquation(problem, fact)
  if (typeof right !== 'string' || typeof left !== 'object' || !('op' in left) || left.op !== 'sub') return
  const upstream = fraction(left.left), downstream = fraction(left.right)
  if (!upstream || !downstream) return
  const read = rawReader(problem)
  const distance = read(upstream.left).exact()
  const against = read(upstream.right), along = read(downstream.right), still = against.constant
  if (distance.cmp(0) <= 0 || read(downstream.left).exact().cmp(distance) !== 0 ||
      still.cmp(own.abs()) !== 0 || along.constant.cmp(still) !== 0 ||
      against.terms.size !== 1 || against.terms.get(current.id)?.cmp(-1) !== 0 ||
      along.terms.size !== 1 || along.terms.get(current.id)?.cmp(1) !== 0) return
  const difference = q(right)
  const speed = q(result.answerKey)
  if (difference.cmp(0) <= 0 || speed.cmp(0) <= 0 || speed.cmp(still) >= 0) return
  const roots = polynomialRoots(problem,left,right)
  if (roots?.id !== current.id || roots.roots.length !== 2 || !roots.roots.some(root => root.cmp(speed) === 0)) return
  const rejected = roots.roots.find(root => root.cmp(speed) !== 0)!
  if (rejected.cmp(0) >= 0 && rejected.cmp(still) < 0) return
  const againstSpeed = still.sub(speed), alongSpeed = still.add(speed)
  const againstTime = distance.div(againstSpeed), alongTime = distance.div(alongSpeed)
  if (againstTime.sub(alongTime).cmp(difference) !== 0) return
  const period = minutesPerPeriod(scene.period)
  const departureTime = quantity(departure.start.minutes, units.time).exact()
  const observedTime = departureTime.add(againstTime.mul(period))
  const moment = result.steps.find(step => step.moment?.markId === markId && q(step.moment.minutes).cmp(observedTime) === 0)?.moment
  if (!moment) return

  const durationUnit = period === 60 ? 'h' : 'min'
  const timeUnit = unitName(durationUnit), distanceUnit = unitName(units.quantity), rateUnit = unitName(units.rate)
  const show = (term: Scalar) => expressionText(term, problem, current.id)
  const delay = format(difference) + ' ' + timeUnit
  const measured = period === 60 ? format(difference.mul(period)) + ' ' + unitName('min') + ' = ' + delay : delay
  const symbol = roots.symbol
  const restriction = '0 ≤ ' + symbol + ' < ' + format(still)
  const choice = format(speed), impossible = format(rejected).replace(/^-/, '−')
  const established = result.steps.find(step => step.established?.parameterId === current.id)?.established
  const steps: Step[] = [
    {title:tr('Почему против течения дольше','Why the upstream trip takes longer'), methodKey:'river-time-difference:slower-leg',
      body:tr('Пусть {{0}} — скорость течения в {{1}}. Скорость относительно берега равна ({{2}}) {{1}} по течению и ({{3}}) {{1}} против течения. В обе стороны нужно пройти {{4}} {{5}}, поэтому путь с меньшей скоростью займёт больше времени.',
        'Let {{0}} be the current speed in {{1}}. The shore speeds are ({{2}}) {{1}} downstream and ({{3}}) {{1}} upstream. Both legs cover {{4}} {{5}}, so the slower upstream leg takes longer.',
        symbol,rateUnit,show(downstream.right),show(upstream.right),format(distance),distanceUnit)},
    {title:tr('Вычитаем время по течению','Subtract the downstream travel time'), methodKey:'river-time-difference:equation',
      body:tr('По условию разница составляет {{0}}. Делим путь на скорость для каждого участка.',
        'The given difference is {{0}}. Find each travel time by dividing distance by speed.',measured),
      model:riverModel(units.rate,units.quantity,durationUnit,[
        {label:riverLegLabel(false),values:[show(upstream.right),format(distance),show(upstream)]},
        {label:riverLegLabel(true),values:[show(downstream.right),format(distance),show(downstream)]},
      ],tr('Из времени против течения вычитаем время по течению.',
        'Subtract the downstream time from the upstream time.') +
        '\n' + show(left) + ' = ' + show(right) + '.')},
    {title:tr('Выбираем допустимый корень','Choose the feasible root'), methodKey:'river-time-difference:feasible-root',
      ...(established && {established}),
      body:tr('Чтобы судно могло идти против течения, нужно {{0}}. После приведения к общему знаменателю и разложения на множители получаем\n{{4}}.\nИз корней {{1}} и {{2}} подходит только {{1}} {{3}}.',
        'For the vessel to move upstream, {{0}} must hold. Use a common denominator and factor the quadratic.\n{{4}}.\nOf the roots {{1}} and {{2}}, only {{1}} {{3}} fits.',
        restriction,choice,impossible,rateUnit,factoredQuadratic(roots)!)},
    {title:tr('Проверяем разницу во времени','Check the difference in travel times'), methodKey:'river-time-difference:check', moment,
      body:tr('Против течения путь занимает {{0}} = {{1}} {{4}}, а по течению — {{2}} = {{3}} {{4}}. Разница {{1}} − {{3}} = {{5}} совпадает с условием. Кнопка «На сцене» показывает разворот после первого участка.',
        'The upstream leg takes {{0}} = {{1}} {{4}} and the downstream leg takes {{2}} = {{3}} {{4}}. The difference, {{1}} − {{3}} = {{5}}, agrees with the problem. The scene cue shows the turn after the first leg.',
        divisionText(distance,againstSpeed),format(againstTime),divisionText(distance,alongSpeed),format(alongTime),timeUnit,delay)},
  ]
  const equationSteps: Step[] = [{title:tr('Находим корни','Find the roots'),
    body:tr('Умножаем обе части на общий знаменатель. ', 'Multiply both sides by the common denominator. ') + (roots.clearing ?? '') + roots.explanation}]
  return {steps,equationSteps}
}
