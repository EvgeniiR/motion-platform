import type { Actor, Relation, Scalar } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { sceneUnits, unitConversion } from '../domain/units'
import { trainLeftEnd } from '../domain/train'
import { tr } from '../i18n/messages'
import { format, reader, unitName, type Linear, type Problem, type Solution, type Step } from './facts'
import { modelTable, travelModel } from './modelTable'

export type MeasuredTrain = Actor & {length:Scalar}
export interface RailPassageMeasurement {
  relation: Relation
  seconds: Rational
  span: Rational
  timeSource: Scalar
  spanSource: Scalar
  rateSource: Scalar
}
type Proof = Pick<Solution,'steps'|'equationSteps'|'equationAlternative'>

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
  const conversions = measurementUnits(problem,data) + unitReading(given,speed,'m/s')
  const distance = format(speed) + ' × ' + format(data.seconds) + ' = ' + format(travelled) + ' ' + m
  const time = format(data.seconds) + ' ' + unitName('s')
  if (pole) return [
    {title:tr('От какого момента считают время?', 'When does timing begin?'),moment:opening,body:
      tr('Отсчёт начинается, когда передняя часть поезда поравнялась со столбом.',
        'Timing begins when the front of the train reaches the pole.')},
    {moment:closing,title:tr('Длина поезда', 'Train length'), body:
    tr('Пока мимо одной отметки проходят все вагоны, поезд смещается на свою длину. ',
      'From the front reaching the post until the rear clears it, the train travels its own length. ') +
    conversions + tr('За {{0}} поезд прошёл {{1}}.', 'In {{0}}, the train travelled {{1}}.',time,distance) +
    (inAnswerUnits ? ' ' + format(length) + ' ' + m + inAnswerUnits + '.' : '')}]
  return [
    {moment:opening,title:tr('Путь за время проезда', 'Distance during the timed passage'),body:conversions +
      tr('За {{0}} передняя часть поезда прошла от начала участка {{1}}.',
        'In {{0}}, the front of the train travelled {{1}} from the near end of the section.',time,distance)},
    {moment:closing,title:tr('Длина поезда', 'Train length'),body:
      tr('Когда последний вагон полностью покинул участок, передняя часть поезда оказалась за его концом на длину состава. Вычтем длину участка из пройденного пути. {{0}} − {{1}} = {{2}} {{3}}{{4}}.',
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
  const path = (span:Rational) => span.cmp(0) === 0 ? 'L' : 'L + ' + format(span)
  const model = modelTable(tr('Два проезда одного поезда', 'Two passages of the same train'), [
    tr('Путь до полного выхода, {{0}}', 'Distance to full clearance, {{0}}', m),
    tr('Длительность, {{0}}', 'Duration, {{0}}', s),
  ], [
    {label: a.span.cmp(0) === 0 ? tr('Мимо отметки', 'Past the marker') : tr('Короткий участок', 'Shorter section'), values:[path(a.span),format(a.seconds)]},
    {label: tr('Длинный участок', 'Longer section'), values:[path(b.span),format(b.seconds)]},
  ], tr('Проезд', 'Passage'))
  const speedStep = {title:tr('Скорость на обоих участках', 'Speed on both sections'), body:
    tr('Вычтем путь короткого проезда из пути длинного: длина поезда L сократится, и останется {{0}} − {{1}} = {{2}} {{3}}. Разность времён равна {{4}} − {{5}} = {{6}} {{7}}. Скорость поезда {{2}} ÷ {{6}} = {{8}} {{9}}.',
      'Subtract the shorter passage distance from the longer one. The train length L cancels, leaving {{0}} − {{1}} = {{2}} {{3}}. The difference in duration is {{4}} − {{5}} = {{6}} {{7}}. The train speed is {{2}} ÷ {{6}} = {{8}} {{9}}.',
      format(b.span),format(a.span),format(diff),m,format(b.seconds),format(a.seconds),format(extra),s,format(speed),ms) +
    finalSpeed}
  const lengthStep = {title:tr('Длина поезда', 'Train length'), body:
    tr('За {{0}} {{1}} передняя часть поезда прошла {{2}} × {{0}} = {{3}} {{4}}. Вычтем длину короткого участка. Длина поезда равна {{3}} − {{5}} = {{6}} {{4}}{{7}}.',
      'In {{0}} {{1}}, the front travelled {{2}} × {{0}} = {{3}} {{4}}. Subtract the shorter section. The train length is {{3}} − {{5}} = {{6}} {{4}}{{7}}.',
      format(a.seconds),s,format(speed),format(speed.mul(a.seconds)),m,format(a.span),format(length),lengthInAnswerUnits)}
  return {steps:[
    {title:tr('Чем различаются два проезда?', 'What differs between the two passages?'),model,body:measurementUnits(problem,a) + measurementUnits(problem,b) +
      tr('Обозначим длину поезда в метрах через L. Когда хвост выходит с участка, голова уже прошла длину участка и ещё L метров.',
        'Let L be the train length in metres. When the rear clears a section, the front has travelled the section length plus L metres.')},
    speedStep, ...(!asksSpeed ? [lengthStep] : []),
  ]}
}

function movingTrains(problem:Problem,result:Solution,train:MeasuredTrain,other:MeasuredTrain,data:RailPassageMeasurement): Proof|undefined {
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
  const toMetresPerSecond = unitConversion('km/h','m/s')!
  const speed = relative.mul(toMetresPerSecond), sum = speed.mul(data.seconds), length = sum.sub(data.span)
  if (length.cmp(0) <= 0 || !matchesAnswer(problem,result,refId(train.length),length,'m')) return
  const showContacts = startsAtZero(problem,train) && startsAtZero(problem,other)
  const openingLabel = together
    ? tr('Голова быстрого поезда у хвоста медленного', 'Faster train’s front reaches slower train’s rear')
    : tr('Передние концы поравнялись', 'The fronts draw level')
  const closingLabel = together
    ? tr('Хвост быстрого поезда у головы медленного', 'Faster train’s rear clears slower train’s front')
    : tr('Хвосты поравнялись', 'The rears draw level')
  const opening = showContacts ? {minutes:'0', caption:openingLabel} : undefined
  const closing = showContacts ? {minutes:data.seconds.div(60).toString(), caption:closingLabel} : undefined
  const subtractLength = tr('Длина состава «{{0}}» равна {{2}} {{4}}. Вычитаем её из суммы длин. {{1}} − {{2}} = {{3}} {{4}}{{5}}.',
    'The length of “{{0}}” is {{2}} {{4}}. Subtract it from the combined length. {{1}} − {{2}} = {{3}} {{4}}{{5}}.',
    other.name,format(sum),format(data.span),format(length),unitName('m'),result.answer !== format(length) + ' ' + unitName('m') ? ' = ' + result.answer : '')
  const time = format(data.seconds), elapsed = unitName('s'), speedUnit = unitName('m/s'), lengthUnit = unitName('m')
  const metresPerKilometre = format(unitConversion('km','m')!), secondsPerHour = format(unitConversion('h','s')!)
  const firstSpeed = a.abs().mul(toMetresPerSecond), secondSpeed = b.abs().mul(toMetresPerSecond)
  const makeRow = (name:string,rate:Rational) => ({
    label:name, values:[format(rate), format(rate) + ' × ' + time + ' = ' + format(rate.mul(data.seconds)), time],
  })
  const model = travelModel([makeRow(train.name,firstSpeed),makeRow(other.name,secondSpeed)],
    speedUnit, lengthUnit, elapsed, tr('Поезд', 'Train'))
  const longerPath = high.mul(toMetresPerSecond).mul(data.seconds), shorterPath = low.mul(toMetresPerSecond).mul(data.seconds)
  const pathRelation = together
    ? tr('Быстрый поезд проходит дополнительно обе длины: сначала длину медленного, затем свою. Поэтому вычитаем путь медленного из пути быстрого.',
      'The faster train gains both lengths: first the slower train’s length, then its own. Subtract the slower train’s distance from the faster train’s.')
    : tr('При встречном движении поезда проходят навстречу друг другу расстояние между хвостами. Когда передние концы поравнялись, это расстояние равно сумме длин поездов. Поэтому складываем их пути.',
      'The oncoming trains close the gap between their rears. When their fronts aligned, that gap equalled the sum of their lengths. Add the two distances travelled.')
  const equationSteps = [
    {title:tr('Путь каждого поезда', 'Distance travelled by each train'), model,
      body:tr('Пусть L — длина искомого поезда в метрах. Оба поезда двигались {{0}} {{1}}. Чтобы выразить скорости в м/с, умножаем значения в км/ч на {{2}} и делим на {{3}}. Затем умножаем каждую скорость на время.',
        'Let L be the required train length in metres. Both trains travelled for {{0}} {{1}}. To convert km/h to m/s, multiply each speed by {{2}} and divide by {{3}}. Then multiply each speed by the duration.',
        time,elapsed,metresPerKilometre,secondsPerHour)},
    {title:tr('Уравнение для длины', 'Equation for the train length'),body:pathRelation + ' ' + tr(
      'Получаем L + {{0}} = {{1}} {{2}} {{3}} = {{4}}. ', 'This gives L + {{0}} = {{1}} {{2}} {{3}} = {{4}}. ',
      format(data.span),format(longerPath),together ? '−' : '+',format(shorterPath),format(sum)) + subtractLength},
  ]
  return {equationSteps, equationAlternative:true, steps:[
    {moment:opening,title:openingLabel,body:
      (together ? tr('Поезда идут в одну сторону. Скорость обгона равна разности их скоростей. ',
        'The trains travel in the same direction. Subtract their speeds to find how fast one gains on the other. ')
        : tr('Поезда идут навстречу. Чтобы найти скорость одного поезда относительно другого, сложим их скорости. ',
          'The trains travel in opposite directions, so add their speeds to find their speed relative to each other. ')) +
      format(high) + (together ? ' − ' : ' + ') + format(low) + ' = ' + format(relative) + ' ' + unitName('km/h') + '. ' +
      tr('Переведём в м/с. {{0}} × {{1}} ÷ {{2}} = {{3}} {{4}}.',
        'Convert to m/s. {{0}} × {{1}} ÷ {{2}} = {{3}} {{4}}.',
        format(relative),metresPerKilometre,secondsPerHour,format(speed),speedUnit)},
    {moment:closing,title:closingLabel,body:
      (together ? tr('Относительно медленного поезда быстрый смещается сначала на длину медленного, пока их головы не поравняются, затем ещё на свою длину, пока его хвост не поравняется с головой медленного. ',
        'Relative to the slower train, the faster train travels one slower-train length until their fronts draw level, then one length of its own until its rear reaches the slower train’s front. ')
        : tr('Когда головы поездов поравнялись, расстояние между хвостами равнялось сумме длин поездов. На столько поезда смещаются друг относительно друга до полного разъезда. ',
          'When the fronts draw level, the distance between the rears is the sum of the train lengths. The trains must close that distance before their rears draw level. ')) +
      measurementUnits(problem,data) + tr('За время проезда относительное смещение равно {{0}} × {{1}} = {{2}} {{3}}. Это сумма длин обоих поездов.',
        'The relative displacement during the passage is {{0}} × {{1}} = {{2}} {{3}}. This is the combined length of both trains.',
        format(speed),format(data.seconds),format(sum),unitName('m'))},

    {title:tr('Длина искомого поезда', 'Length of the train in question'),body:subtractLength},
  ]}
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
  if (other && data.length === 1) return movingTrains(problem,result,train,other,data[0])
  if (other) return
  if (data.length === 2) return twoPasses(problem,result,train,data[0],data[1])
  if (data.length !== 1) return
  const velocity = reader(problem)(train.stages[0].rate,sceneUnits(scene).rate).exact().mul(unitConversion(sceneUnits(scene).rate,'m/s')!)
  const length = velocity.abs().mul(data[0].seconds).sub(data[0].span)
  if (velocity.cmp(0) === 0 || length.cmp(0) <= 0 || !matchesAnswer(problem,result,refId(train.length),length,'m')) return
  return {steps:onePass(problem,train,data[0],velocity,result)}
}
