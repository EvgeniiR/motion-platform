import type { Actor, Scalar } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { sceneUnits, unitConversion } from '../domain/units'
import { tr } from '../i18n/messages'
import type { TrainEvidence } from './evidence'
import { format, reader, unitName, type Problem, type Step } from './facts'
import type { Premises } from './intervals'
import { travelModel } from './modelTable'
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
  const beforeSeconds = beforeTime.mul(60), afterSeconds = afterTime.mul(60)
  const changeAt = trainMeasurement(problem,change.start.minutes,'min',switchTime.mul(60),'s')
  const beforeSpeed = firstRate.div(60), afterSpeed = afterRate.div(60)
  const arrival = (start.cmp(0) === 0 ? '' : format(start.mul(60)) + ' + ') + divisionText(approachDistance,beforeSpeed)
  const perSecond = units.quantity + '/s'
  const beforeDisplay = trainMeasurement(problem,approach.rate,units.rate,beforeSpeed,perSecond)
  const afterDisplay = trainMeasurement(problem,change.rate,units.rate,afterSpeed,perSecond)
  const speedChange = tr('Смена скорости', 'Speed change')
  const model = travelModel([
    {label:tr('До смены скорости', 'Before the speed change'), moment:entryMoment, values:[
      format(beforeSpeed), format(beforeSpeed) + ' × ' + format(beforeSeconds) + ' = ' + format(beforeDistance), format(beforeSeconds),
    ]},
    {label:tr('После смены скорости', 'After the speed change'), moment:{minutes:switchTime.toString(),caption:speedChange}, values:[
      format(afterSpeed), format(path) + ' − ' + format(beforeDistance) + ' = ' + format(remaining),
      divisionText(remaining,afterSpeed) + ' = ' + format(afterSeconds),
    ]},
  ], unitName(perSecond), unit, unitName('s'), tr('Этап', 'Phase'))
  return [
    {title:tr('Когда голова поезда достигла отметки?', 'When did the front reach the marker?'),body:
      tr('От головы поезда до отметки «{{0}}» было {{1}} {{2}}. Начальная скорость {{3}}. Голова поезда достигла отметки в момент {{4}} = {{5}} с.',
        'The front started {{1}} {{2}} from “{{0}}”. At {{3}}, it reached the marker at {{4}} = {{5}} s.',
        entryMark.label,format(approachDistance),unit,beforeDisplay,arrival,format(entry.mul(60))),moment:entryMoment},
    {title:tr('Два этапа проезда', 'Two phases of passage'),model,body:measuredSpan + distance + ' ' +
      tr('Скорость изменилась через {{0}} от начала наблюдения, спустя {{1}} − {{2}} = {{3}} с после достижения отметки. Новая скорость {{4}}. Из всего пути вычтем путь за первые {{3}} с, а остаток поделим на новую скорость.',
        'The speed changed {{0}} after the observation began, or {{1}} − {{2}} = {{3}} s after reaching the marker. The new speed was {{4}}. Subtract the distance travelled in the first {{3}} s, then divide the remaining distance by the new speed.',
        changeAt,format(switchTime.mul(60)),format(entry.mul(60)),format(beforeSeconds),afterDisplay)},
    {title:tr('Длительность полного проезда', 'Time to pass completely'),body:
      tr('Сложим длительности двух этапов. От входа до полного выхода пройдёт {{0}} + {{1}} = {{2}} с.',
        'Add the durations of the two phases. The full passage takes {{0}} + {{1}} = {{2}} s.',
        format(beforeSeconds),format(afterSeconds),format(beforeSeconds.add(afterSeconds))),moment:exitMoment},
  ]
}
