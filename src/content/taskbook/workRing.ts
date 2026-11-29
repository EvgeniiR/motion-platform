import type { Actor, Lesson, Scalar, Scene } from '../../domain/model'
import { resolveQuantity } from '../../domain/units'
import { q } from '../../domain/rational'
import { actor, add, div, mul, neg, SceneBuilder, stage, sub, time, type TaskRow } from './builder'

const parameterQuestion = (paramId: string) => ({kind:'parameter' as const, paramId})

function minutes(b: SceneBuilder, duration: Scalar) {
  return resolveQuantity(duration, b.parameters, 'min').toString()
}

function ring(b: SceneBuilder, lap: Scalar, duration: Scalar, actors: Actor[]): Scene {
  return {environment:'ring', unit:'m', period:'minute', extent:lap, duration:minutes(b, duration),
    landmarks:[{id:'start', label:'Старт', at:'0'}], actors}
}

function accumulation(b: SceneBuilder, environment: 'work' | 'tank', unit: string,
  extent: Scalar, duration: Scalar, actors: Actor[], period: Scene['period'] = 'hour'): Scene {
  return {environment, unit, period, extent, duration:minutes(b, duration), initialStock:'0', landmarks:[], actors}
}

function runner(b: SceneBuilder, id: 'first' | 'second', initial: Scalar, rate: Scalar, start: Scalar = '0') {
  const {participants, glyph} = b.row as TaskRow & {participants?: string[]; glyph?: 'runner' | 'cyclist'}
  const name = id === 'first' ? participants?.[0] ?? 'Первый участник' : participants?.[1] ?? 'Второй участник'
  return actor(id, name, glyph ?? 'runner', initial, [stage(id + '-start', time(start), rate)])
}

/** The head start in both overtaking setups is a positive arc strictly shorter than a lap. */
function firstLapFraction(b: SceneBuilder, gap: Scalar, lap: Scalar) {
  const trial = resolveQuantity(div(gap, lap), b.parameters, '1')
  const fraction = b.unknown('leadFraction', 'Начальный отрыв в долях круга', trial.toString(), '1',
    {min:'0', minExclusive:true, max:'1', maxExclusive:true})
  b.eq(mul(fraction, lap), gap, 'm')
}

function circularMeeting(b: SceneBuilder, opposite: boolean): Lesson {
  const lap = b.given('lapLength', 'Длина круга', 'm')
  const first = b.given('firstSpeed', 'Скорость первого участника', 'm/min')
  const second = b.given('secondSpeed', 'Скорость второго участника', 'm/min')
  const ordinal = Number(b.row.givens.ordinal)
  const lead = opposite ? '0' : b.given('gap', 'Начальный отрыв второго участника', 'm')
  if (!opposite) {
    firstLapFraction(b, lead, lap)
    const difference = sub(first, second)
    const trial = resolveQuantity(difference, b.parameters, 'm/min')
    const advantage = b.unknown('advantage', 'Преимущество первого в скорости', trial.toString(), 'm/min')
    b.eq(advantage, difference, 'm/min')
  }
  const relativeDistance = opposite ? mul(lap, String(ordinal)) : add(lead, mul(lap, String(ordinal - 1)))
  const duration = div(relativeDistance, opposite ? add(first, second) : sub(first, second))
  const scene = ring(b, lap, duration, [
    runner(b, 'first', '0', first),
    runner(b, 'second', lead, opposite ? neg(second) : second),
  ])
  return b.lesson(scene, {kind:'firstCoincidence', firstId:'first', secondId:'second', afterMinutes:'0', ordinal})
}

function observedOvertakes(b: SceneBuilder): Lesson {
  const lap = b.given('lapLength', 'Длина круга', 'm')
  const delay = b.given('delayMinutes', 'Задержка старта второго', 'min')
  const firstMeet = b.given('firstOvertakeMinutes', 'От старта второго до первого обгона', 'min')
  const interval = b.given('nextOvertakeMinutes', 'Между соседними обгонами', 'min')
  const advantage = div(lap, interval)
  const second = b.unknown('secondSpeed', 'Скорость второго участника', b.row.answer.value, 'm/min')
  const first = sub(second, advantage)
  // The second runner gains the initial head start at the first overtake.
  b.eq(mul(first, delay), mul(advantage, firstMeet), 'm')
  firstLapFraction(b, mul(advantage, firstMeet), lap)
  const scene = ring(b, lap, add(add(delay, firstMeet), interval), [
    runner(b, 'first', '0', first),
    runner(b, 'second', '0', second, delay),
  ])
  return b.lesson(scene, parameterQuestion('secondSpeed'))
}

const people = ['Первый исполнитель', 'Второй исполнитель', 'Третий исполнитель']
function worker(i: number, rate: Scalar, start: Scalar = '0', finish?: Scalar) {
  const id = 'worker-' + (i + 1)
  const stages = [stage(id + '-start', time(start), rate)]
  if (finish !== undefined) stages.push(stage(id + '-finish', time(finish), '0'))
  return actor(id, people[i], 'worker', '0', stages)
}

function soloToTogether(b: SceneBuilder): Lesson {
  const hours = b.row.givens.soloHours
  if (!Array.isArray(hours)) throw new Error('Expected individual completion times')
  const order = b.known('order', 'Весь заказ', '1', 'job')
  const rates = hours.map((value, i) =>
    div(order, b.known('soloHours' + i, 'Время отдельно · ' + people[i], value, 'h')))
  const duration = div(order, rates.reduce(add))
  const scene = accumulation(b, 'work', 'job', order, duration, rates.map((rate, i) => worker(i, rate)))
  return b.lesson(scene, {kind:'stockTarget', target:order, answerUnit:'h'})
}

function togetherDifference(b: SceneBuilder): Lesson {
  const first = actor('faster', 'Быстрый исполнитель', 'worker', '0', [])
  const second = actor('slower', 'Медленный исполнитель', 'worker', '0', [])
  const scene: Scene = {environment:'work', unit:'job', period:'hour', extent:'1', duration:'60',
    initialStock:'0', landmarks:[], actors:[first, second]}
  const lesson = b.lesson(scene, {kind:'stockTarget', target:'1'})
  lesson.workComparison = {
    actorIds:[first.id, second.id], questionRun:b.row.question === 'slowerHours' ? 'second' : 'first',
    facts:[
      {id:'togetherHours', kind:'completion', run:'together', value:String(b.row.givens.togetherHours), unit:'h'},
      {id:'timeDifferenceHours', kind:'difference', longer:'second', value:String(b.row.givens.timeDifferenceHours), unit:'h'},
    ],
  }
  return lesson
}

function staggeredWork(b: SceneBuilder): Lesson {
  const order = b.given('target', 'Размер заказа', 'item')
  const first = b.given('firstRate', 'Производительность первого исполнителя', 'item/h')
  const second = b.given('secondRate', 'Производительность второго исполнителя', 'item/h')
  const delay = b.given('delayHours', 'Время работы до подключения второго', 'h')
  const soloTime = div(order, first)
  const finishedBeforeJoin = resolveQuantity(soloTime, b.parameters, 'h').cmp(resolveQuantity(delay, b.parameters, 'h')) <= 0
  const finish = finishedBeforeJoin ? soloTime : add(delay, div(sub(order, mul(first, delay)), add(first, second)))
  const scene = accumulation(b, 'work', 'item', order, finish, [worker(0, first), worker(1, second, delay)])
  return b.lesson(scene, {kind:'stockTarget', target:order, answerUnit:'h'})
}

function compareOrders(b: SceneBuilder): Lesson {
  const firstVolume = b.given('firstVolume', 'Размер первой партии', 'item')
  const secondVolume = b.given('secondVolume', 'Размер второй партии', 'item')
  const rateGap = b.given('rateDifference', 'Разность производительностей', 'item/h')
  const timeGap = b.given('timeDifferenceHours', 'Разность времени выполнения заказов', 'h')
  const askedFirst = b.row.question === 'firstRate'
  const secondTrial = askedFirst ? q(b.row.answer.value).sub(String(b.row.givens.rateDifference)) : q(b.row.answer.value)
  const second = b.unknown('secondRate', 'Производительность второго исполнителя', secondTrial.toString(), 'item/h')
  let first: Scalar = add(second, rateGap)
  if (askedFirst) {
    const firstRate = b.unknown('firstRate', 'Производительность первого исполнителя', b.row.answer.value, 'item/h')
    b.eq(firstRate, first, 'item/h')
    first = firstRate
  }
  const firstTime = div(firstVolume, first)
  const secondTime = div(secondVolume, second)
  b.eq(sub(secondTime, firstTime), timeGap, 'h')
  const scene = accumulation(b, 'work', 'item', add(firstVolume, secondVolume), secondTime, [
    worker(0, first, '0', firstTime), worker(1, second, '0', secondTime),
  ])
  return b.lesson(scene, parameterQuestion(askedFirst ? 'firstRate' : 'secondRate'))
}

function fillAndDrain(b: SceneBuilder): Lesson {
  const capacity = b.given('capacity', 'Вместимость бака', 'L')
  const initial = b.given('initialStock', 'Начальный объём', 'L')
  const inlet = b.given('inlet', 'Подача через впускную трубу', 'L/min')
  const outlet = b.given('outlet', 'Расход через слив', 'L/min')
  const close = b.given('closeMinutes', 'Момент закрытия слива', 'min')
  const scene = accumulation(b, 'tank', 'L', capacity, add(close, div(capacity, inlet)), [
    actor('inlet', 'Подающая труба', 'inlet', '0', [stage('inlet-open', time(), inlet)]),
    actor('outlet', 'Слив', 'outlet', '0', [
      stage('outlet-open', time(), neg(outlet)), stage('outlet-close', time(close), '0'),
    ]),
  ], 'minute')
  return b.lesson({...scene, initialStock:initial}, {kind:'stockTarget', target:capacity})
}

function pairTimes(b: SceneBuilder): Lesson {
  const order = b.known('order', 'Весь заказ', '1', 'job')
  const ab = div(order, b.given('firstSecondHours', 'Время первого и второго вместе', 'h'))
  const ac = div(order, b.given('firstThirdHours', 'Время первого и третьего вместе', 'h'))
  const bc = div(order, b.given('secondThirdHours', 'Время второго и третьего вместе', 'h'))
  // Each person occurs twice in the three measured pair contributions.
  const together = div(add(add(ab, ac), bc), '2')
  const rates = [bc, ac, ab].map((without, i) => {
    const trial = resolveQuantity(sub(together, without), b.parameters, 'job/h')
    return b.unknown('rate-' + (i + 1), 'Производительность · ' + people[i], trial.toString(), 'job/h')
  })
  b.eq(add(rates[0], rates[1]), ab, 'job/h')
  b.eq(add(rates[0], rates[2]), ac, 'job/h')
  b.eq(add(rates[1], rates[2]), bc, 'job/h')
  const scene = accumulation(b, 'work', 'job', order, div(order, together), rates.map((rate, i) => worker(i, rate)))
  return b.lesson(scene, {kind:'stockTarget', target:order, answerUnit:'h'})
}

export function workRing(row: TaskRow): Lesson {
  const b = new SceneBuilder(row)
  const lesson = buildFamily(b)
  for (const p of lesson.parameters) {
    if (p.given) p.domain = {min:'0', minExclusive:!['initialStock', 'closeMinutes', 'delayHours'].includes(p.id)}
  }
  return lesson
}

function buildFamily(b: SceneBuilder): Lesson {
  switch (b.row.family) {
    case 'ring-opposite': return circularMeeting(b, true)
    case 'ring-pursuit': return circularMeeting(b, false)
    case 'ring-observed-overtakes': return observedOvertakes(b)
    case 'work-solo-to-together': return soloToTogether(b)
    case 'work-together-difference': return togetherDifference(b)
    case 'work-stagger': return staggeredWork(b)
    case 'work-rate-compare': return compareOrders(b)
    case 'tank-fill-drain': return fillAndDrain(b)
    case 'work-pairs': return pairTimes(b)
    default: throw new Error('Unknown work or ring family: ' + b.row.family)
  }
}
