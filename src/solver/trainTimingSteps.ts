import type { Actor, Scalar } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { sceneUnits, unitConversion } from '../domain/units'
import { tr } from '../i18n/messages'
import type { TrainEvidence } from './evidence'
import { format, reader, unitName, type Problem, type Step } from './facts'
import type { Premises } from './intervals'
import { divisionText } from './notation'

/** Put a disclosed speed or time in the units used for the calculation. A
 * negative velocity can still be stated as a positive speed in the problem. */
export function trainMeasurement(problem:Problem, scalar:Scalar|undefined, usualUnit:string, value:Rational, unit:string) {
  const input = typeof scalar === 'object' && 'op' in scalar && scalar.op === 'sub' && scalar.left === '0' ? scalar.right : scalar
  const parameter = typeof input === 'object' && 'param' in input ? problem.parameters.find(p => p.id === input.param) : undefined
  const originalUnit = parameter?.unit || usualUnit
  const target = format(value) + ' ' + unitName(unit)
  const factor = unitConversion(originalUnit,unit)
  if (!factor || factor.cmp(1) === 0) return target
  return format(value.div(factor)) + ' ' + unitName(originalUnit) + ' = ' + target
}

export function trainTimingSteps(problem:Problem, proof:Premises, actor:Actor, span:Rational, length:Rational, evidence:TrainEvidence): Step[]|undefined {
  if (problem.question.kind !== 'trainPassage') return
  const {scene,question} = problem
  const {direction,entryMoment,exitMoment} = evidence
  const entry = q(evidence.entry), exit = q(evidence.exit)
  const covered = proof.intervals.filter(p => (!p.end || p.end.cmp(entry) > 0) && p.start.cmp(exit) < 0)
    .map(p => p.actors.get(actor.id)!)
  const first = covered[0]
  if (!first || covered.some(m => m.rate.terms.size || m.rate.constant.cmp(0) !== direction)) return
  const units = sceneUnits(scene), unit = unitName(units.quantity)
  const entryMark = scene.landmarks.find(m => m.id === question.entryMarkId)!
  const exitMark = scene.landmarks.find(m => m.id === question.exitMarkId)!
  const roles = [entryMark.role,exitMark.role]
  const bridge = roles.includes('bridgeStart') && roles.includes('bridgeEnd')
  const path = span.add(length)
  const totalDistance = format(span) + ' + ' + format(length) + ' = ' + format(path) + ' ' + unit
  const read = reader(problem)
  const entryAt = read(entryMark.at,units.quantity), exitAt = read(exitMark.at,units.quantity)
  const [low,high] = direction > 0 ? [entryAt,exitAt] : [exitAt,entryAt]
  const measuredSpan = span.cmp(0) > 0 && !low.terms.size && !high.terms.size && low.constant.cmp(0) !== 0 && high.constant.cmp(0) !== 0
    ? tr('Расстояние между отметками равно {{0}} − {{1}} = {{2}} {{3}}. ', 'The landmarks are {{0}} − {{1}} = {{2}} {{3}} apart. ',
      format(high.constant),low.constant.cmp(0) < 0 ? '(' + format(low.constant) + ')' : format(low.constant),format(span),unit) : ''
  const distance = span.cmp(0) === 0
    ? tr('От момента, когда передняя часть поезда поравнялась с отметкой, до момента, когда её минует последний вагон, поезд проходит свою длину — {{0}} {{1}}.',
      'From the front reaching the marker to the rear clearing it, the train travels its own length, {{0}} {{1}}.',format(length),unit)
    : bridge
      ? tr('От въезда на мост до выхода последнего вагона поезд проходит длину моста и свою длину. Всего {{0}}.',
        'From the front entering the bridge to the last carriage leaving it, the train travels the bridge length plus its own length, {{0}}.',totalDistance)
      : tr('От входа на участок до выхода последнего вагона поезд проходит длину участка и свою длину. Всего {{0}}.',
        'From the front entering the section to the last carriage leaving it, the train travels the section length plus its own length, {{0}}.',totalDistance)
  const firstRate = first.rate.constant.abs().div(proof.period)
  const firstStage = actor.stages[first.next-1]
  if (covered.every(m => m.rate.constant.cmp(first.rate.constant) === 0)) {
    const ratePerSecond = firstRate.div(60)
    const speed = trainMeasurement(problem,firstStage?.rate,units.rate,ratePerSecond,units.quantity+'/s')
    return [
      {title:tr('Путь поезда', 'Distance travelled'),body:measuredSpan + distance,moment:entryMoment},
      {title:tr('Время проезда', 'Passage time'),body:
        tr('Скорость поезда {{0}}. Чтобы пройти {{1}} {{2}}, потребуется {{3}} = {{4}} {{5}}.',
          'The train speed is {{0}}. Covering {{1}} {{2}} takes {{3}} = {{4}} {{5}}.',
          speed,format(path),unit,divisionText(path,ratePerSecond),format(path.div(ratePerSecond)),unitName('s')),moment:exitMoment},
    ]
  }

  // One speed change during the passage. The distance before the change comes
  // from its stated clock time, independently of the final clearance time.
  const [approach,change] = actor.stages
  if (firstStage !== approach || !change || approach.start.kind !== 'time' || change.start.kind !== 'time' ||
    covered.some(m => m.next !== 1 && m.next !== 2)) return
  const start = read(approach.start.minutes,'min').exact()
  const switchTime = read(change.start.minutes,'min').exact()
  if (switchTime.cmp(entry) <= 0 || switchTime.cmp(exit) >= 0) return
  const rightAtStart = read(actor.initial,units.quantity).minus(entryAt).exact()
  const approachDistance = direction > 0 ? rightAtStart.mul(-1) : rightAtStart.sub(length)
  if (approachDistance.cmp(0) < 0 || start.add(approachDistance.div(firstRate)).cmp(entry) !== 0) return
  const afterRate = covered.at(-1)!.rate.constant.abs().div(proof.period)
  const beforeTime = switchTime.sub(entry), beforeDistance = firstRate.mul(beforeTime)
  const remaining = path.sub(beforeDistance), afterTime = remaining.div(afterRate)
  if (remaining.cmp(0) <= 0 || switchTime.add(afterTime).cmp(exit) !== 0) return
  const elapsed = beforeTime.add(afterTime)
  const speed1 = trainMeasurement(problem,approach.rate,units.rate,firstRate,units.quantity+'/min')
  const speed2 = trainMeasurement(problem,change.rate,units.rate,afterRate,units.quantity+'/min')
  const changeAt = trainMeasurement(problem,change.start.minutes,'min',switchTime,'min')
  const arrival = (start.cmp(0) === 0 ? '' : format(start) + ' + ') + divisionText(approachDistance,firstRate)
  return [
    {title:tr('Когда начинается отсчёт?', 'When does timing start?'),body:tr('От передней части поезда до отметки «{{0}}» было {{1}} {{2}}. Начальная скорость {{3}}. До отметки поезд дошёл через {{4}} = {{5}} мин от начала наблюдения.',
      'The front of the train started {{1}} {{2}} from “{{0}}”. Its initial speed was {{3}}. The front reached the marker {{4}} = {{5}} min after the observation began.',
      entryMark.label,format(approachDistance),unit,speed1,arrival,format(entry)),moment:entryMoment},
    {title:tr('Путь до смены скорости', 'Distance before the change of speed'),body:
      tr('Момент смены скорости по условию — {{0}}. К этому моменту от начала проезда прошло {{1}} − {{2}} = {{3}} мин. Поезд успел пройти {{4}} × {{3}} = {{5}} {{6}}.',
        'The given time of the speed change is {{0}}. By then the train had been passing the marker for {{1}} − {{2}} = {{3}} min, covering {{4}} × {{3}} = {{5}} {{6}}.',
        changeAt,format(switchTime),format(entry),format(beforeTime),format(firstRate),format(beforeDistance),unit)},
    {title:tr('Пока не пройдёт последний вагон', 'Time until the rear clears'),body:measuredSpan + distance + ' ' +
      tr('Осталось {{0}} − {{1}} = {{2}} {{3}}. При новой скорости {{4}} на это нужно {{5}} = {{6}} мин. Весь проезд занял {{7}} + {{6}} = {{8}} мин = {{9}} с.',
        'That leaves {{0}} − {{1}} = {{2}} {{3}}. At the new speed of {{4}}, this takes {{5}} = {{6}} min. The complete passage took {{7}} + {{6}} = {{8}} min = {{9}} s.',
        format(path),format(beforeDistance),format(remaining),unit,speed2,divisionText(remaining,afterRate),format(afterTime),format(beforeTime),format(elapsed),format(elapsed.mul(60))),moment:exitMoment},
  ]
}
