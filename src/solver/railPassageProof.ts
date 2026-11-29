import type { Actor, Scalar } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { sceneUnits, unitConversion } from '../domain/units'
import { tr } from '../i18n/messages'
import { format, reader, unitName, type Linear, type Problem, type Solution, type Step } from './facts'

type MeasuredTrain = Actor & {length:Scalar}
type Data = {span:Rational; seconds:Rational}
type Proof = Pick<Solution,'steps'>

const refId = (s:Scalar) => typeof s === 'object' && 'param' in s ? s.param : undefined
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

function fullPassages(problem:Problem, train:MeasuredTrain, other?:MeasuredTrain): Data[] {
  const read = reader(problem), measurements:Data[] = []
  const sceneRate = sceneUnits(problem.scene).rate
  const length = read(train.length,'m')
  // Use the signed scene rates to distinguish passing a slower train from meeting oncoming traffic.
  const rateScale = unitConversion(sceneRate,'m/s')!
  const distanceScale = unitConversion(problem.scene.unit,'m')!
  const marks = problem.scene.landmarks.map(mark => read(mark.at,problem.scene.unit).times(distanceScale))
  const first = read(train.stages[0].rate,sceneRate).times(rateScale)
  const relative = other ? first.minus(read(other.stages[0].rate,sceneRate).times(rateScale)) : first
  const expectedRate = other && relative.exact().cmp(0) < 0 ? relative.times(q(-1)) : relative
  for (const relation of problem.relations ?? []) {
    if (!unitConversion(relation.unit,'m')) continue
    for (const [travel,distance] of [[relation.left,relation.right],[relation.right,relation.left]]) {
      for (const [time,rate] of factors(travel,'mul')) {
        const timeParam = problem.parameters.find(p => p.id === refId(time))
        if (!timeParam?.value || !unitConversion(timeParam.unit,'s') || !equal(read(rate,'m/s'),expectedRate)) continue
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
          measurements.push({seconds,span})
          break
        }
      }
    }
  }
  return measurements
}

function onePass(data:Data, speed:Rational, result:Solution, given?:Problem['parameters'][number]): Step[] {
  const travelled = speed.mul(data.seconds)
  const m = unitName('m'), ms = unitName('m/s')
  const length = travelled.sub(data.span)
  const inAnswerUnits = result.answer !== format(length) + ' ' + m ? ' = ' + result.answer : ''
  const pole = data.span.cmp(0) === 0
  const conversion = given?.value && format(given.value) + ' ' + unitName(given.unit) !== format(speed) + ' ' + ms
    ? format(given.value) + ' ' + unitName(given.unit) + ' = ' + format(speed) + ' ' + ms + '. ' : ''
  return [
    {title:tr('Какой путь прошёл поезд?', 'How far did the train travel?'),
      body:(pole ? tr('От первого до последнего вагона мимо одной отметки проходит весь поезд. За это время он перемещается на собственную длину.',
        'Timing starts when the front reaches the post and ends when the rear reaches it. During that time the train moves its own length.')
        : tr('Сначала передняя часть поезда проходит весь участок. Пока последний вагон выходит с участка, передняя часть проходит ещё одну длину поезда.',
          'The front first travels the length of the section. It then travels one train length farther before the rear clears the exit.'))},
    {title:tr('Путь за время проезда', 'Distance during the timed passage'), body:
      conversion + tr('За {{0}} {{1}} при скорости {{2}} {{3}} поезд прошёл {{2}} × {{0}} = {{4}} {{5}}.',
        'In {{0}} {{1}} at {{2}} {{3}}, the train travelled {{2}} × {{0}} = {{4}} {{5}}.',
        format(data.seconds),unitName('s'),format(speed),ms,format(travelled),m)},
    {title:tr('Длина поезда', 'Train length'), body:pole
      ? tr('Путь передней части от начала до конца отсчёта равен длине поезда. Ответ {{0}}.',
        'The distance travelled by the front during the passage is the train length, {{0}}.', result.answer)
      : tr('Из пройденного пути вычтем длину участка. {{0}} − {{1}} = {{2}} {{3}}{{4}}.',
        'Subtract the length of the section from the total distance. {{0}} − {{1}} = {{2}} {{3}}{{4}}.',
        format(travelled), format(data.span), format(length), m, inAnswerUnits)},
  ]
}

function twoPasses(problem:Problem, result:Solution, train:MeasuredTrain, first:Data, second:Data): Proof|undefined {
  const [a,b] = first.span.cmp(second.span) < 0 ? [first,second] : [second,first]
  const diff = b.span.sub(a.span), extra = b.seconds.sub(a.seconds)
  if (diff.cmp(0) <= 0 || extra.cmp(0) <= 0) return
  const speed = diff.div(extra), length = speed.mul(a.seconds).sub(a.span)
  const asksSpeed = matchesAnswer(problem,result,refId(train.stages[0].rate),speed,'m/s')
  if (length.cmp(0) <= 0 || (!asksSpeed && !matchesAnswer(problem,result,refId(train.length),length,'m'))) return
  const m = unitName('m'), s = unitName('s'), ms = unitName('m/s')
  const lengthInAnswerUnits = !asksSpeed && result.answer !== format(length) + ' ' + m ? ' = ' + result.answer : ''
  const speedStep = {title:tr('Скорость на обоих участках', 'Speed on both sections'), body:
    tr('На дополнительные {{0}} {{1}} ушло {{2}} {{3}}. Скорость поезда равна {{0}} ÷ {{2}} = {{4}} {{5}}.',
      'The extra {{0}} {{1}} took {{2}} {{3}}. The train speed is {{0}} ÷ {{2}} = {{4}} {{5}}.',
      format(diff), m, format(extra), s, format(speed), ms) +
    (asksSpeed && result.answer !== format(speed) + ' ' + ms ? tr(' В единицах ответа это {{0}}.', ' In the requested units this is {{0}}.',result.answer) : '')}
  const lengthStep = {title:tr('Длина поезда', 'Train length'), body:
    tr('За {{0}} {{1}} передняя часть поезда прошла {{2}} × {{0}} = {{3}} {{4}}. Вычтем длину короткого участка. Длина поезда равна {{3}} − {{5}} = {{6}} {{4}}{{7}}.',
      'In {{0}} {{1}}, the front travelled {{2}} × {{0}} = {{3}} {{4}}. Subtract the shorter section. The train length is {{3}} − {{5}} = {{6}} {{4}}{{7}}.',
      format(a.seconds),s,format(speed),format(speed.mul(a.seconds)),m,format(a.span),format(length),lengthInAnswerUnits)}
  return {steps:[
    {title:tr('Чем различаются два проезда?', 'What differs between the two passages?'),body:
      tr('На каждом участке передняя часть поезда проходит длину участка и длину самого поезда. Поезд один и тот же. Вычтем длину короткого участка из длины длинного. Дополнительный путь равен {{0}} − {{1}} = {{2}} {{3}}. Разность времён равна {{4}} − {{5}} = {{6}} {{7}}.',
        'Each time, the front travels the section length plus one train length. The same train passes both sections, so the extra distance is {{0}} − {{1}} = {{2}} {{3}}. The extra time is {{4}} − {{5}} = {{6}} {{7}}.',
        format(b.span),format(a.span),format(diff),m,format(b.seconds),format(a.seconds),format(extra),s)},
    speedStep, ...(!asksSpeed ? [lengthStep] : []),
  ]}
}

function movingTrains(problem:Problem,result:Solution,train:MeasuredTrain,other:MeasuredTrain,data:Data): Step[]|undefined {
  const read = reader(problem)
  const rateUnit = sceneUnits(problem.scene).rate, scale = unitConversion(rateUnit,'km/h')!
  const a = read(train.stages[0].rate,rateUnit).exact().mul(scale)
  const b = read(other.stages[0].rate,rateUnit).exact().mul(scale)
  if (!a.cmp(0) || !b.cmp(0)) return
  const relative = a.sub(b).abs(), together = a.cmp(0) === b.cmp(0)
  const [high,low] = a.abs().cmp(b.abs()) >= 0 ? [a.abs(),b.abs()] : [b.abs(),a.abs()]
  const [rear,front] = a.cmp(b) > 0 ? [train,other] : [other,train]
  // In coordinates increasing to the right, the train with the higher signed rate
  // first touches the other with its right end, whatever their travel directions.
  const sceneLength = problem.scene.unit
  if (!equal(read(rear.initial,sceneLength),read(front.initial,sceneLength).minus(read(front.length,sceneLength)))) return
  const speed = relative.mul('5/18'), sum = speed.mul(data.seconds), length = sum.sub(data.span)
  if (length.cmp(0) <= 0 || !matchesAnswer(problem,result,refId(train.length),length,'m')) return
  return [
    {title:tr('Скорость одного поезда относительно другого', 'Speed of one train relative to the other'),body:
      (together ? tr('Поезда едут в одну сторону. За каждый час быстрый поезд нагоняет медленный на разность их путей. ',
        'The trains travel in the same direction. Each hour the faster train gains the difference between their distances. ')
        : tr('Поезда идут навстречу. Чтобы найти скорость одного поезда относительно другого, сложим их скорости. ',
          'The trains travel in opposite directions, so add their speeds to find their speed relative to each other. ')) +
      format(high) + (together ? ' − ' : ' + ') + format(low) + ' = ' + format(relative) + ' ' + unitName('km/h') + ' = ' + format(speed) + ' ' + unitName('m/s') + '.'},
    {title:tr('От первого касания до полного разъезда', 'From first contact to full clearance'),body:
      tr('Посмотрим из окна одного поезда. Передняя часть другого поезда проходит вдоль всего нашего состава. Чтобы прошёл и последний вагон, нужно проехать ещё длину другого поезда. Относительный путь равен сумме длин. За {{0}} {{1}} это {{2}} × {{0}} = {{3}} {{4}}.',
        'Imagine watching from one train. The front of the other train travels the full length of yours, then one more train length until its rear is clear. The relative distance is the combined length of both trains. In {{0}} {{1}} it covers {{2}} × {{0}} = {{3}} {{4}}.',
        format(data.seconds),unitName('s'),format(speed),format(sum),unitName('m'))},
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
  const data = fullPassages(problem,train,other)
  if (other && data.length === 1) {
    const steps = movingTrains(problem,result,train,other,data[0])
    return steps && {steps}
  }
  if (other) return
  if (data.length === 2) return twoPasses(problem,result,train,data[0],data[1])
  if (data.length !== 1) return
  const speed = reader(problem)(train.stages[0].rate,sceneUnits(scene).rate).exact().mul(unitConversion(sceneUnits(scene).rate,'m/s')!)
  const length = speed.mul(data[0].seconds).sub(data[0].span)
  if (speed.cmp(0) <= 0 || length.cmp(0) <= 0 || !matchesAnswer(problem,result,refId(train.length),length,'m')) return
  return {steps:onePass(data[0],speed,result,problem.parameters.find(p => p.id === refId(train.stages[0].rate)))}
}
