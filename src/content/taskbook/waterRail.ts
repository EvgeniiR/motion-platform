import type { Actor, Landmark, Lesson, Scalar, Scene, Stage } from '../../domain/model'
import { resolveQuantity } from '../../domain/units'
import { SceneBuilder, type TaskRow, actor, add, after, div, mul, neg, reaches, stage, sub, time } from './builder'

const speedUnit = 'km/h'

function horizon(b: SceneBuilder, elapsed: Scalar): string {
  return resolveQuantity(elapsed, b.parameters, 'min').toString()
}

function river(b: SceneBuilder, span: Scalar, current: Scalar, elapsed: Scalar, actors: Actor[]): Scene {
  return {
    environment:'river', unit:'km', period:'hour', extent:span, current,
    duration:horizon(b, elapsed), actors,
    landmarks:[
      {id:'upstream', label:'Верхняя пристань', at:'0', appearance:'pier'},
      {id:'downstream', label:'Нижняя пристань', at:span, appearance:'pier'},
    ],
  }
}

function moor(id: string, actorId: string, markId: string): Stage {
  return {...stage(id, reaches(actorId, markId), '0'), docked:true}
}

/** Positive coordinates follow the current. A moored boat has zero shore speed. */
function roundTrip(span: Scalar, own: Scalar, options: {againstFirst?: boolean; wait?: Scalar; delay?: Scalar} = {}): Actor {
  const {againstFirst, wait, delay} = options
  const home = againstFirst ? 'downstream' : 'upstream'
  const far = againstFirst ? 'upstream' : 'downstream'
  const outward = againstFirst ? neg(own) : own
  const back = againstFirst ? own : neg(own)
  return actor('boat', 'Катер', 'boat', againstFirst ? span : '0', [
    stage('depart', time(delay), outward),
    ...(wait ? [moor('arrive-far', 'boat', far), stage('return', after(wait), back)]
      : [stage('return', reaches('boat', far), back)]),
    moor('homecoming', 'boat', home),
  ])
}

function water(b: SceneBuilder): Lesson {
  const {row} = b
  const span = b.given('distance', 'Расстояние между пристанями', 'km')
  const ask = {kind:'parameter', paramId:row.question} as const
  if (row.family === 'river-leg-times') {
    const down = b.given('downstreamMinutes', 'Время по течению', 'min')
    const up = b.given('upstreamMinutes', 'Время против течения', 'min')
    const own = b.unknown('boatSpeed', 'Собственная скорость катера', 12, speedUnit)
    const current = b.unknown('current', 'Скорость течения', 2, speedUnit, {min:'0'})
    const lesson = b.lesson(river(b, span, current, add(down, up), [roundTrip(span, own)]), ask)
    lesson.eventFacts = [
      {id:'timed-downstream', kind:'elapsed', fromStageId:'depart', toStageId:'return', minutes:down},
      {id:'timed-upstream', kind:'elapsed', fromStageId:'return', toStageId:'homecoming', minutes:up},
    ]
    return lesson
  }
  if (row.family === 'river-time-difference') {
    const own = b.given('boatSpeed', 'Собственная скорость катера', speedUnit)
    const difference = b.given('timeDifferenceMinutes', 'Разность времени в пути', 'min')
    const current = b.unknown('current', 'Скорость течения', 1, speedUnit, {min:'0'})
    // The downstream leg takes at most distance / still-water speed.
    const window = add(difference, mul('2', div(span, own)))
    const lesson = b.lesson(river(b, span, current, window, [roundTrip(span, own, {againstFirst:true})]), ask)
    lesson.eventFacts = [{id:'longer-upstream-leg', kind:'elapsed', fromStageId:'depart', toStageId:'return',
      minutes:add(div(span, add(own, current)), difference)}]
    return lesson
  }
  const current = b.given('current', 'Скорость течения', speedUnit)
  if (row.family === 'river-opposite') {
    const down = b.given('boatSpeed', 'Собственная скорость по течению', speedUnit)
    const up = b.given('upstreamBoatSpeed', 'Собственная скорость против течения', speedUnit)
    const boats = [
      actor('boat', 'Первое судно', 'boat', '0', [stage('depart-down', time(), down), moor('arrive-down', 'boat', 'downstream')]),
      actor('second', 'Второе судно', 'boat', span, [stage('depart-up', time(), neg(up)), moor('arrive-up', 'second', 'upstream')]),
    ]
    return b.lesson(river(b, span, current, div(span, add(down, up)), boats),
      {kind:'firstCoincidence', firstId:'boat', secondId:'second', afterMinutes:'0'})
  }
  const own = b.unknown('boatSpeed', 'Собственная скорость катера',
    resolveQuantity(current, b.parameters, speedUnit).add(12).toString(), speedUnit)
  if (row.family === 'river-return-dwell') {
    const total = b.given('elapsedMinutes', 'Время всего рейса', 'min')
    const wait = b.given('stopMinutes', 'Стоянка у пристани', 'min')
    const lesson = b.lesson(river(b, span, current, total, [roundTrip(span, own, {wait})]), ask)
    lesson.eventFacts = [{id:'timed-trip', kind:'elapsed', fromStageId:'depart', toStageId:'homecoming', minutes:total}]
    return lesson
  }
  if (row.family === 'river-raft-return') {
    const delay = b.given('delayMinutes', 'Отправление катера после плота', 'min')
    const path = b.given('raftDistance', 'Путь плота к возвращению катера', 'km')
    const raft = actor('raft', 'Плот', 'raft', '0', [stage('release', time(), '0')])
    const lesson = b.lesson(river(b, span, current, div(path, current), [roundTrip(span, own, {delay}), raft]), ask)
    lesson.eventFacts = [{id:'drift-at-return', kind:'distanceAtStage', stageId:'homecoming', actorId:'raft', distance:path}]
    return lesson
  }
  throw new Error('Unknown river task family: ' + row.family)
}

function rail(b: SceneBuilder, extent: Scalar, elapsed: Scalar, actors: Actor[], landmarks: Landmark[] = []): Scene {
  return {environment:'rail', period:'minute', unit:'m', extent, duration:horizon(b, elapsed), actors, landmarks}
}

function train(id: string, name: string, start: Scalar, length: Scalar, speed: Scalar): Actor {
  return {...actor(id, name, 'train', start, [stage(id + '-move', time(), speed)]), length}
}

function railPassage(b: SceneBuilder): Lesson {
  const two = b.row.family === 'rail-two-crossings'
  const speed = two ? b.unknown('speed', 'Скорость поезда', 72, speedUnit) : b.given('speed', 'Скорость поезда', speedUnit)
  const length = b.unknown('trainLength', 'Длина поезда', 240, 'm')
  const pole = !two && b.row.givens.lengthObstruction === 0
  const first = pole ? '0' : b.given(two ? 'firstObstruction' : 'lengthObstruction', 'Длина первого участка', 'm')
  const firstTime = b.given(two ? 'firstSeconds' : 'seconds', 'Время полного проезда', 's')
  b.eq(mul(speed, firstTime), add(first, length), 'm')
  // The right endpoint is the nose. Start when the nose first touches the entrance.
  const vehicle = train('train', 'Поезд', length, length, speed)
  const marks: Landmark[] = []
  function section(id: string, name: string, start: Scalar, span: Scalar) {
    if (resolveQuantity(span, b.parameters, 'm').cmp(0) === 0) {
      marks.push({id, label:'Столб', at:start, appearance:'sign'})
    } else {
      marks.push({id:id + '-entry', label:name + ' · начало', at:start, appearance:'sign'},
        {id:id + '-exit', label:name + ' · конец', at:add(start, span), appearance:'sign'})
    }
  }
  section('first', 'Первый участок', length, first)
  let extent = add(add(length, first), length)
  let elapsed = firstTime
  if (two) {
    const second = b.given('secondObstruction', 'Длина второго участка', 'm')
    const secondTime = b.given('secondSeconds', 'Время проезда второго участка', 's')
    b.eq(mul(speed, secondTime), add(second, length), 'm')
    // The second observation begins where the first full passage ends.
    section('second', 'Второй участок', extent, second)
    extent = add(add(extent, second), length)
    elapsed = add(firstTime, secondTime)
  }
  return b.lesson(rail(b, extent, elapsed, [vehicle], marks), {kind:'parameter', paramId:b.row.question})
}

function railCrossing(b: SceneBuilder): Lesson {
  const firstSpeed = b.given('firstSpeed', 'Скорость первого поезда', speedUnit)
  const secondSpeed = b.given('secondSpeed', 'Скорость второго поезда', speedUnit)
  const secondLength = b.given('secondLength', 'Длина второго поезда', 'm')
  const firstLength = b.unknown('firstLength', 'Длина первого поезда', 200, 'm')
  const elapsed = b.given('seconds', 'Время от первого до последнего касания', 's')
  const sameDirection = b.row.givens.sameDirection === true
  const firstFaster = resolveQuantity(firstSpeed, b.parameters, speedUnit).cmp(resolveQuantity(secondSpeed, b.parameters, speedUnit)) > 0
  const faster = firstFaster ? firstSpeed : secondSpeed
  const slower = firstFaster ? secondSpeed : firstSpeed
  const relative = sameDirection ? sub(faster, slower) : add(firstSpeed, secondSpeed)
  const lengths = add(firstLength, secondLength)
  b.eq(mul(relative, elapsed), lengths, 'm')
  // In a passing maneuver the faster train initially touches the rear of the slower.
  // In opposite directions the two noses touch. x always denotes the geometric right end.
  const firstStart = sameDirection ? (firstFaster ? firstLength : lengths) : add(firstLength, mul(secondSpeed, elapsed))
  const secondStart = sameDirection ? (firstFaster ? lengths : secondLength) : add(firstStart, secondLength)
  const trains = [
    train('first', 'Первый поезд', firstStart, firstLength, firstSpeed),
    train('second', 'Второй поезд', secondStart, secondLength, sameDirection ? secondSpeed : neg(secondSpeed)),
  ]
  const extent = sameDirection ? add(lengths, mul(faster, elapsed)) : add(secondStart, mul(firstSpeed, elapsed))
  return b.lesson(rail(b, extent, elapsed, trains), {kind:'parameter', paramId:'firstLength'})
}

export function waterRail(row: TaskRow): Lesson {
  const b = new SceneBuilder(row)
  switch (row.family) {
    case 'rail-passage':
    case 'rail-two-crossings': return railPassage(b)
    case 'rail-train-crossing': return railCrossing(b)
    default: return water(b)
  }
}
