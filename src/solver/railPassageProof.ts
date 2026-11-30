import type { Actor, Relation, Scalar } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { sceneUnits, unitConversion } from '../domain/units'
import { trainLeftEnd } from '../domain/train'
import { tr } from '../i18n/messages'
import { format, reader, unitName, type Linear, type Problem, type Solution, type Step } from './facts'

export type MeasuredTrain = Actor & {length:Scalar}
export interface RailPassageMeasurement {
  relation: Relation
  seconds: Rational
  span: Rational
  timeSource: Scalar
  spanSource: Scalar
  rateSource: Scalar
}
type Proof = Pick<Solution,'steps'>

const refId = (s:Scalar) => typeof s === 'object' && 'param' in s ? s.param : undefined
const speedId = (s:Scalar) => refId(typeof s === 'object' && 'op' in s && s.op === 'sub' && s.left === '0' ? s.right : s)

function unitReading(parameter:Problem['parameters'][number]|undefined,value:Rational,unit:string) {
  const scale = parameter && unitConversion(parameter.unit,unit)
  if (!parameter?.value || !scale || scale.cmp(1) === 0) return ''
  return format(parameter.value.abs()) + ' ' + unitName(parameter.unit) + ' = ' + format(value) + ' ' + unitName(unit) + '. '
}

function measurementUnits(problem: Problem, measurement: RailPassageMeasurement): string {
  const time = problem.parameters.find(p => p.id === refId(measurement.timeSource))
  const span = problem.parameters.find(p => p.id === refId(measurement.spanSource))
  return unitReading(time, measurement.seconds, 's') + unitReading(span, measurement.span, 'm')
}
const factors = (s:Scalar, op:'mul'|'add') => typeof s === 'object' && 'op' in s && s.op === op
  ? [[s.left,s.right], [s.right,s.left]] as const : []
const equal = (a:Linear,b:Linear) => {
  const difference = a.minus(b)
  return difference.terms.size === 0 && difference.constant.cmp(0) === 0
}

function matchesAnswer(problem:Problem, result:Solution, id:string|undefined, value:Rational, unit:string) {
  if (result.status !== 'solved' || problem.question.kind !== 'parameter' || problem.question.paramId !== id) return false
  const target = problem.parameters.find(p => p.id === id)
  const scale = target && unitConversion(unit,target.unit)
  return scale && value.mul(scale).toString() === result.answerKey
}

function passageSides(travel: Scalar, distance: Scalar, train: MeasuredTrain): [Scalar, Scalar][] {
  // An exercise may give the same equality already solved for the train length.
  if (refId(distance) === refId(train.length)) {
    if (typeof travel === 'object' && 'op' in travel && travel.op === 'sub') {
      return [[travel.left, {op:'add', left:distance, right:travel.right}]]
    }
    return [[travel, {op:'add', left:distance, right:'0'}]]
  }
  return [[travel,distance]]
}

export function measuredRailPassages(problem:Problem, train:MeasuredTrain, other?:MeasuredTrain): RailPassageMeasurement[] {
  const read = reader(problem), measurements:RailPassageMeasurement[] = []
  const sceneRate = sceneUnits(problem.scene).rate
  const length = read(train.length,'m')
  // Use the signed scene rates to distinguish passing a slower train from meeting oncoming traffic.
  const rateScale = unitConversion(sceneRate,'m/s')!
  const distanceScale = unitConversion(problem.scene.unit,'m')!
  const marks = problem.scene.landmarks.map(mark => read(mark.at,problem.scene.unit).times(distanceScale))
  const first = read(train.stages[0].rate,sceneRate).times(rateScale)
  const relative = other ? first.minus(read(other.stages[0].rate,sceneRate).times(rateScale)) : first
  for (const relation of problem.relations ?? []) {
    if (!unitConversion(relation.unit,'m')) continue
    for (const [travel,distance] of [...passageSides(relation.left,relation.right,train), ...passageSides(relation.right,relation.left,train)]) {
      for (const [time,rate] of factors(travel,'mul')) {
        const timeParam = problem.parameters.find(p => p.id === refId(time))
        if (!timeParam?.value || !unitConversion(timeParam.unit,'s')) continue
        const measured = read(rate,'m/s')
        if (!equal(measured,relative) && !equal(measured,relative.times(q(-1)))) continue
        const seconds = read(time,'s').exact()
        if (seconds.cmp(0) <= 0) continue
        for (const [trainLength,remaining] of factors(distance,'add')) {
          if (refId(trainLength) !== refId(train.length) || !equal(read(trainLength,'m'),length)) continue
          if (other && refId(remaining) !== refId(other.length)) continue
          if (typeof remaining === 'string' && q(remaining).cmp(0) !== 0) continue
          const span = read(remaining,'m').exact()
          if (span.cmp(0) < 0) continue
          if (!other && !marks.some(left => marks.some(right => {
            const gap = right.minus(left)
            return !gap.terms.size && gap.constant.cmp(span) === 0
          }))) continue
          measurements.push({seconds,span,relation,timeSource:time,spanSource:remaining,rateSource:rate})
          break
        }
      }
    }
  }
  return measurements
}

function startsAtZero(problem: Problem, train: MeasuredTrain): boolean {
  const start = train.stages[0].start
  return start.kind === 'time' && equal(reader(problem)(start.minutes ?? '0','min'),reader(problem)('0','min'))
}

export function railFrontAtStart(problem: Problem, train: MeasuredTrain, direction: number): Linear | undefined {
  if (!startsAtZero(problem,train)) return
  const {scene} = problem, read = reader(problem)
  const right = read(train.initial,scene.unit)
  return direction > 0 ? right : trainLeftEnd(right,read(train.length,scene.unit))
}

export function railSectionContacts(problem: Problem, nose: Linear, span: Rational, direction: number) {
  const {scene} = problem, read = reader(problem)
  const scale = unitConversion('m',scene.unit)!
  const far = nose.plus(read('1',scene.unit).times(span.mul(scale).mul(direction)))
  const entry = scene.landmarks.find(mark => equal(read(mark.at,scene.unit),nose))
  const exit = scene.landmarks.find(mark => equal(read(mark.at,scene.unit),far))
  if (entry && exit) return {entry, exit, far}
}

export function railTrainsInitiallyTouch(problem: Problem, train: MeasuredTrain, other: MeasuredTrain, signedOrder: number): boolean {
  const [left,right] = signedOrder > 0 ? [train,other] : [other,train]
  const unit = problem.scene.unit, read = reader(problem)
  return equal(read(left.initial,unit),trainLeftEnd(read(right.initial,unit),read(right.length,unit)))
}

function onePass(problem:Problem, train:MeasuredTrain, data:RailPassageMeasurement, velocity:Rational, result:Solution): Step[] {
  const speed = velocity.abs()
  const given = problem.parameters.find(p => p.id === speedId(train.stages[0].rate))
  const direction = velocity.cmp(0)
  const nose = railFrontAtStart(problem,train,direction)
  const contacts = nose && railSectionContacts(problem,nose,data.span,direction)
  const opening = contacts && {minutes:'0',markId:contacts.entry.id,caption:tr('Голова поезда у начала отсчёта','The front reaches the entry')}
  const closing = contacts && {minutes:data.seconds.div(60).toString(),markId:contacts.exit.id,caption:tr('Хвост поезда завершает проезд','The rear completes the passage')}
  const travelled = speed.mul(data.seconds)
  const m = unitName('m')
  const length = travelled.sub(data.span)
  const inAnswerUnits = result.answer !== format(length) + ' ' + m ? ' = ' + result.answer : ''
  const pole = data.span.cmp(0) === 0
  const movement = measurementUnits(problem,data) + unitReading(given,speed,'m/s') +
    tr('За {{0}} {{1}} поезд прошёл {{2}} × {{0}} = {{3}} {{4}}.',
      'In {{0}} {{1}}, the train travelled {{2}} × {{0}} = {{3}} {{4}}.',
      format(data.seconds),unitName('s'),format(speed),format(travelled),m)
  if (pole) return [
    {title:tr('От какого момента считают время?', 'When does timing begin?'),moment:opening,body:
      tr('Отсчёт начинается, когда передняя часть поезда поравнялась со столбом.',
        'Timing begins when the front of the train reaches the pole.')},
    {moment:closing,title:tr('Длина поезда', 'Train length'), body:
    tr('Пока мимо одной отметки проходят все вагоны, поезд смещается на свою длину. ',
      'From the front reaching the post until the rear clears it, the train travels its own length. ') +
    movement + (inAnswerUnits ? ' ' + format(length) + ' ' + m + inAnswerUnits + '.' : '')}]
  return [
    {moment:opening,title:tr('Путь за время проезда', 'Distance during the timed passage'),body:movement},
    {moment:closing,title:tr('Длина поезда', 'Train length'),body:
      tr('Когда последний вагон покинул участок, голова поезда уже была на длину состава за его концом. Вычтем длину участка из пути головы поезда. {{0}} − {{1}} = {{2}} {{3}}{{4}}.',
        'When the rear cleared the section, the front was one train length beyond the far end. Subtract the section length from the distance the front travelled. {{0}} − {{1}} = {{2}} {{3}}{{4}}.',
        format(travelled),format(data.span),format(length),m,inAnswerUnits)},
  ]
}

function twoPasses(problem:Problem, result:Solution, train:MeasuredTrain, first:RailPassageMeasurement, second:RailPassageMeasurement): Proof|undefined {
  const [a,b] = first.span.cmp(second.span) < 0 ? [first,second] : [second,first]
  const diff = b.span.sub(a.span), extra = b.seconds.sub(a.seconds)
  if (diff.cmp(0) <= 0 || extra.cmp(0) <= 0) return
  const speed = diff.div(extra), length = speed.mul(a.seconds).sub(a.span)
  const asksSpeed = matchesAnswer(problem,result,speedId(train.stages[0].rate),speed,'m/s')
  if (length.cmp(0) <= 0 || (!asksSpeed && !matchesAnswer(problem,result,refId(train.length),length,'m'))) return
  const m = unitName('m'), s = unitName('s'), ms = unitName('m/s')
  const lengthInAnswerUnits = !asksSpeed && result.answer !== format(length) + ' ' + m ? ' = ' + result.answer : ''
  const targetUnit = problem.parameters.find(p => p.id === speedId(train.stages[0].rate))?.unit
  const scale = asksSpeed && targetUnit ? unitConversion('m/s',targetUnit) : undefined
  const finalSpeed = scale && scale.cmp(1) !== 0
    ? tr(' Переведём скорость в {{0}}. {{1}} × {{2}} = {{3}}.',
      ' In {{0}}, the speed is {{1}} × {{2}} = {{3}}.', unitName(targetUnit!), format(speed), format(scale), result.answer) : ''
  const speedStep = {title:tr('Скорость на обоих участках', 'Speed on both sections'), body:
    tr('На дополнительные {{0}} {{1}} ушло {{2}} {{3}}. Скорость поезда равна {{0}} ÷ {{2}} = {{4}} {{5}}.',
      'The extra {{0}} {{1}} took {{2}} {{3}}. The train speed is {{0}} ÷ {{2}} = {{4}} {{5}}.',
      format(diff), m, format(extra), s, format(speed), ms) +
    finalSpeed}
  const lengthStep = {title:tr('Длина поезда', 'Train length'), body:
    tr('За {{0}} {{1}} передняя часть поезда прошла {{2}} × {{0}} = {{3}} {{4}}. Вычтем длину короткого участка. Длина поезда равна {{3}} − {{5}} = {{6}} {{4}}{{7}}.',
      'In {{0}} {{1}}, the front travelled {{2}} × {{0}} = {{3}} {{4}}. Subtract the shorter section. The train length is {{3}} − {{5}} = {{6}} {{4}}{{7}}.',
      format(a.seconds),s,format(speed),format(speed.mul(a.seconds)),m,format(a.span),format(length),lengthInAnswerUnits)}
  return {steps:[
    {title:tr('Чем различаются два проезда?', 'What differs between the two passages?'),body:measurementUnits(problem,a) + measurementUnits(problem,b) +
      tr('Когда хвост выходит с участка, голова уже прошла длину участка и ещё одну длину поезда. Поезд один и тот же, поэтому дополнительный путь равен {{0}} − {{1}} = {{2}} {{3}}. Разность времён равна {{4}} − {{5}} = {{6}} {{7}}.',
        'When the rear clears a section, the front has travelled the section length plus one train length. The same train passes both sections, so the extra distance is {{0}} − {{1}} = {{2}} {{3}}. The extra time is {{4}} − {{5}} = {{6}} {{7}}.',
        format(b.span),format(a.span),format(diff),m,format(b.seconds),format(a.seconds),format(extra),s)},
    speedStep, ...(!asksSpeed ? [lengthStep] : []),
  ]}
}

function movingTrains(problem:Problem,result:Solution,train:MeasuredTrain,other:MeasuredTrain,data:RailPassageMeasurement): Step[]|undefined {
  const read = reader(problem)
  const rateUnit = sceneUnits(problem.scene).rate, scale = unitConversion(rateUnit,'km/h')!
  const a = read(train.stages[0].rate,rateUnit).exact().mul(scale)
  const b = read(other.stages[0].rate,rateUnit).exact().mul(scale)
  if (!a.cmp(0) || !b.cmp(0)) return
  const relative = a.sub(b).abs(), together = a.cmp(0) === b.cmp(0)
  const [high,low] = a.abs().cmp(b.abs()) >= 0 ? [a.abs(),b.abs()] : [b.abs(),a.abs()]
  // In coordinates increasing to the right, the train with the higher signed rate
  // first touches the other with its right end, whatever their travel directions.
  if (!railTrainsInitiallyTouch(problem,train,other,a.cmp(b))) return
  const speed = relative.mul('5/18'), sum = speed.mul(data.seconds), length = sum.sub(data.span)
  if (length.cmp(0) <= 0 || !matchesAnswer(problem,result,refId(train.length),length,'m')) return
  const showContacts = startsAtZero(problem,train) && startsAtZero(problem,other)
  const opening = showContacts ? {minutes:'0', caption:together
    ? tr('Голова быстрого поезда у хвоста медленного', 'Faster train’s front reaches slower train’s rear')
    : tr('Передние концы поравнялись', 'The fronts draw level')} : undefined
  const closing = showContacts ? {minutes:data.seconds.div(60).toString(), caption:together
    ? tr('Хвост быстрого поезда у головы медленного', 'Faster train’s rear clears slower train’s front')
    : tr('Хвосты поравнялись', 'The rears draw level')} : undefined
  return [
    {moment:opening,title:tr('Скорость одного поезда относительно другого', 'Speed of one train relative to the other'),body:
      (together ? tr('Поезда идут в одну сторону. Скорость обгона равна разности их скоростей. ',
        'The trains travel in the same direction. Subtract their speeds to find how fast one gains on the other. ')
        : tr('Поезда идут навстречу. Чтобы найти скорость одного поезда относительно другого, сложим их скорости. ',
          'The trains travel in opposite directions, so add their speeds to find their speed relative to each other. ')) +
      format(high) + (together ? ' − ' : ' + ') + format(low) + ' = ' + format(relative) + ' ' + unitName('km/h') + ' = ' + format(speed) + ' ' + unitName('m/s') + '.'},
    {moment:closing,title:tr('Почему складываются длины поездов?', 'Why add the two train lengths?'),body:
      (together ? tr('При обгоне голова быстрого поезда сначала проходит вдоль всего медленного. Затем быстрый поезд смещается ещё на свою длину, пока его хвост не поравняется с головой медленного. ',
        'To overtake, the front of the faster train first passes the entire slower train. The faster train must then gain its own length for its rear to reach the front of the slower train. ')
        : tr('Когда головы поездов поравнялись, расстояние между хвостами равнялось сумме длин поездов. На столько поезда смещаются друг относительно друга до полного разъезда. ',
          'When the fronts draw level, the distance between the rears is the sum of the train lengths. The trains must close that distance before their rears draw level. ')) +
      measurementUnits(problem,data) + tr('Сумма длин равна {{0}} × {{1}} = {{2}} {{3}}.',
        'The combined length of both trains is {{0}} × {{1}} = {{2}} {{3}}.',
        format(speed),format(data.seconds),format(sum),unitName('m'))},

    {title:tr('Длина искомого поезда', 'Length of the train in question'),body:
      tr('Из суммы длин вычитаем известную длину другого поезда. {{0}} − {{1}} = {{2}} {{3}}{{4}}.',
        'Subtract the known train length from the combined length. {{0}} − {{1}} = {{2}} {{3}}{{4}}.',
        format(sum),format(data.span),format(length),unitName('m'),result.answer !== format(length) + ' ' + unitName('m') ? ' = ' + result.answer : '')},
  ]
}

/** First recognize the actual train lengths, rates and timed distance equalities.
 * The general solver has already checked every relation and the requested answer. */
export function railPassageProof(problem:Problem,result:Solution): Proof|undefined {
  const {scene,question} = problem
  if (scene.environment !== 'rail' || question.kind !== 'parameter' || result.status !== 'solved' ||
    scene.actors.length > 2 || !scene.actors.length) return
  const trains = scene.actors.filter((a):a is MeasuredTrain => a.glyph === 'train' && a.length !== undefined &&
    refId(a.length) !== undefined && a.stages.length === 1 && a.stages[0].start.kind === 'time' && !a.stages[0].graph)
  if (trains.length !== scene.actors.length) return
  const train = trains.length === 1 ? trains[0] : trains.find(t => refId(t.length) === question.paramId)
  if (!train) return
  const other = trains.find(t => t !== train)
  if (other && (train.trialId !== other.trialId || JSON.stringify(train.stages[0].start) !== JSON.stringify(other.stages[0].start))) return
  const data = measuredRailPassages(problem,train,other)
  if (other && data.length === 1) {
    const steps = movingTrains(problem,result,train,other,data[0])
    return steps && {steps}
  }
  if (other) return
  if (data.length === 2) return twoPasses(problem,result,train,data[0],data[1])
  if (data.length !== 1) return
  const velocity = reader(problem)(train.stages[0].rate,sceneUnits(scene).rate).exact().mul(unitConversion(sceneUnits(scene).rate,'m/s')!)
  const length = velocity.abs().mul(data[0].seconds).sub(data[0].span)
  if (velocity.cmp(0) === 0 || length.cmp(0) <= 0 || !matchesAnswer(problem,result,refId(train.length),length,'m')) return
  return {steps:onePass(problem,train,data[0],velocity,result)}
}
