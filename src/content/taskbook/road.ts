import type { Actor, Landmark, Lesson, Question, Scalar, Stage, Trigger } from '../../domain/model'
import { q } from '../../domain/rational'
import { resolveQuantity } from '../../domain/units'
import { SceneBuilder, actor, add, after, div, mul, neg, reaches, stage, sub, time, type TaskRow } from './builder'

const speedUnit = 'km/h'
const mark = (id: string, label: string, at: Scalar): Landmark => ({id, label, at})
const finish = (who: string): Stage => stage(who + '-arrives', reaches(who, 'finish'), '0')
const asked = (paramId: string): Question => ({kind:'parameter', paramId})
const start = () => mark('start', 'Старт', '0')

function roadLesson(b: SceneBuilder, extent: Scalar, elapsed: Scalar, actors: Actor[], landmarks: Landmark[], question: Question): Lesson {
  const duration = resolveQuantity(elapsed, b.parameters, 'min').toString()
  for (const person of actors) {
    const names = b.row.actors
    const key = person.id === 'slow' ? 'first' : person.id === 'fast' ? 'second' : person.id
    const name = names?.[key]
    if (name) person.name = name
    else if (names?.traveller) person.name = names.traveller + (person.id === 'plan' ? ' по расписанию' : ' фактически')
    if (/автомобиль|шаттл|автобус|машин|фургон|пикап|микроавтобус|фур[аы]/iu.test(person.name)) person.glyph = 'car'
    else if (/велосипед|самокат/iu.test(person.name)) person.glyph = 'cyclist'
    else if (/бегун|пешеход/iu.test(person.name)) person.glyph = 'runner'
  }
  return b.lesson({environment:'road', period:'hour', unit:'km', duration, extent, actors, landmarks}, question)
}

function averageRoad(b: SceneBuilder): Lesson {
  const {givens} = b.row
  const byTime = b.row.family === 'road-average-time'
  const shares: Scalar[] = []
  const fractional = Array.isArray(givens.fractions)
  const scale = fractional ? b.unknown('scale', byTime ? 'Полное время маршрута' : 'Полная длина маршрута',
    60, byTime ? 'min' : 'km') : undefined
  const quantities = fractional ? givens.fractions : byTime ? givens.minutes : givens.distances
  if (!Array.isArray(quantities) || !Array.isArray(givens.speeds) || quantities.length !== givens.speeds.length)
    throw new Error('Each road segment needs a speed and a length or duration')
  let elapsed: Scalar | undefined
  let travelled: Scalar | undefined
  const stages: Stage[] = []
  const landmarks: Landmark[] = [start()]
  let nextStart: Trigger = time()
  for (let i = 0; i < quantities.length; i++) {
    const section = String(i + 1)
    const speed = b.known('speeds' + i, 'Скорость на участке ' + section, givens.speeds[i], speedUnit)
    let size: Scalar
    if (scale) {
      const share = b.known('fractions' + i, 'Доля ' + (byTime ? 'времени' : 'пути') + ' на участке ' + section, quantities[i], '')
      shares.push(share)
      size = mul(share, scale)
    } else {
      size = b.known((byTime ? 'minutes' : 'distances') + i, (byTime ? 'Длительность' : 'Длина') + ' участка ' + section,
        quantities[i], byTime ? 'min' : 'km')
    }
    const duration = byTime ? size : div(size, speed)
    const distance = byTime ? mul(size, speed) : size
    stages.push(stage('leg-' + section, nextStart, speed))
    elapsed = elapsed ? add(elapsed, duration) : duration
    travelled = travelled ? add(travelled, distance) : distance
    landmarks.push(mark('end-' + section, i === quantities.length - 1 ? 'Финиш' : 'Пункт ' + section, travelled))
    nextStart = byTime ? time(elapsed) : reaches('traveller', 'end-' + section)
    if (i === 0 && q(String(givens.stopMinutes ?? 0)).cmp(0) > 0) {
      const pause = b.given('stopMinutes', 'Продолжительность остановки', 'min')
      stages.push(stage('pause', nextStart, '0'))
      nextStart = after(pause)
      elapsed = add(elapsed, pause)
    }
  }
  if (shares.length) b.eq(shares.reduce(add), '1', '1')
  const end = 'journey-end'
  stages.push(stage(end, nextStart, '0'))
  const question: Question = {kind:'averageSpeed', actorId:'traveller', fromMinutes:'0', toStageId:end}
  return roadLesson(b, travelled!, elapsed!, [actor('traveller', 'Путешественник', 'car', '0', stages)], landmarks, question)
}

function encounterRoad(b: SceneBuilder): Lesson {
  const opposite = b.row.family === 'road-opposite-delay'
  const delay = b.given('delayMinutes', 'Интервал между стартами', 'min')
  const knownSpeed = (id: string, label: string) => b.row.question === id
    ? b.unknown(id, label, b.row.answer.value, speedUnit)
    : b.given(id, label, speedUnit)
  const first = knownSpeed('firstSpeed', 'Скорость первого участника')
  const second = knownSpeed('secondSpeed', 'Скорость второго участника')
  const interval = b.row.question === 'minutesSinceSecondStart'
    ? b.unknown('minutesSinceSecondStart', 'Время от второго старта до встречи', b.row.answer.value, 'min')
    : b.given(opposite ? 'meetAfterMinutes' : 'catchAfterMinutes', 'Время от второго старта до встречи', 'min')
  const elapsed = add(delay, interval)
  const firstPath = mul(first, elapsed)
  const secondPath = mul(second, interval)
  const distance = opposite ? b.given('distance', 'Расстояние между стартами', 'km') : firstPath
  const meetingPoint = opposite ? sub(distance, secondPath) : secondPath
  const actors = [actor('first', 'Первый участник', 'cyclist', '0', [stage('first-departs', time(), first),
    stage('meeting', reaches('first', 'meeting-point'), first)]),
    actor('second', 'Второй участник', 'cyclist', opposite ? distance : '0', [stage('second-departs', time(delay), opposite ? neg(second) : second)])]
  const landmarks = [start(), mark('meeting-point', 'Место встречи', meetingPoint)]
  if (opposite) landmarks.push(mark('other', 'Второй старт', distance))
  const lesson = roadLesson(b, distance, elapsed, actors, landmarks, asked(b.row.question))
  lesson.eventFacts = [{id:'until-encounter', kind:'elapsed', fromStageId:'second-departs', toStageId:'meeting', minutes:interval}]
  return lesson
}

function durationGap(b: SceneBuilder): Lesson {
  const d = b.given('distance', 'Длина маршрута', 'km')
  const delta = b.given('speedDifference', 'Разность скоростей', speedUnit)
  const gap = b.given('timeDifferenceHours', 'Разность времени в пути', 'h')
  const findFast = b.row.question === 'fasterSpeed'
  const unknown = b.unknown(b.row.question, findFast ? 'Скорость быстрого участника' : 'Скорость медленного участника', b.row.answer.value, speedUnit)
  const slow = findFast ? sub(unknown, delta) : unknown
  const fast = findFast ? unknown : add(unknown, delta)
  b.eq(sub(div(d, slow), div(d, fast)), gap, 'h')
  const riders = [actor('slow', 'Медленный участник', 'cyclist', '0', [stage('slow-start', time(), slow), finish('slow')]),
    actor('fast', 'Быстрый участник', 'cyclist', '0', [stage('fast-start', time(), fast), finish('fast')])]
  return roadLesson(b, d, div(d, slow), riders, [start(), mark('finish', 'Финиш', d)], asked(b.row.question))
}

function recoverDelay(b: SceneBuilder): Lesson {
  const distance = b.given('remainingDistance', 'Оставшееся расстояние', 'km')
  const usual = b.given('usualSpeed', 'Скорость по расписанию', speedUnit)
  const delay = b.given('delayMinutes', 'Опоздание при отправлении', 'min')
  const speed = b.unknown('actualSpeed', 'Фактическая скорость', b.row.answer.value, speedUnit)
  const planned = div(distance, usual)
  b.eq(add(delay, div(distance, speed)), planned, 'min')
  const riders = [actor('plan', 'По расписанию', 'car', '0', [stage('plan-start', time(), usual), finish('plan')]),
    actor('actual', 'Фактически', 'car', '0', [stage('actual-start', time(delay), speed), finish('actual')])]
  riders[0].trialId = 'По расписанию'
  riders[1].trialId = 'Фактическая поездка'
  return roadLesson(b, distance, planned, riders, [start(), mark('finish', 'Пункт назначения', distance)], asked(b.row.question))
}

function equalArrival(b: SceneBuilder): Lesson {
  const firstLeg = b.given('firstSegmentDistance', 'Длина первого участка', 'km')
  const secondLeg = b.given('secondSegmentDistance', 'Длина второго участка', 'km')
  const firstSpeed = b.given('firstSegmentSpeed', 'Скорость на первом участке', speedUnit)
  const advantage = b.given('secondSpeedAdvantage', 'Прибавка скорости на втором участке', speedUnit)
  const constant = b.unknown('constantSpeed', 'Постоянная скорость первого участника', b.row.answer.value, speedUnit)
  const nextSpeed = add(constant, advantage)
  const total = add(firstLeg, secondLeg)
  b.eq(div(total, constant), add(div(firstLeg, firstSpeed), div(secondLeg, nextSpeed)), 'h')
  const actors = [actor('first', 'Первый участник', 'car', '0', [stage('first-departs', time(), constant), finish('first')]),
    actor('second', 'Второй участник', 'car', '0', [stage('second-departs', time(), firstSpeed),
      stage('changes-speed', reaches('second', 'checkpoint'), nextSpeed), finish('second')])]
  return roadLesson(b, total, div(total, constant), actors,
    [start(), mark('checkpoint', 'Контрольный пункт', firstLeg), mark('finish', 'Финиш', total)], asked(b.row.question))
}

export function road(row: TaskRow): Lesson {
  const builder = new SceneBuilder(row)
  switch (row.family) {
    case 'road-average-time':
    case 'road-average-distance': return averageRoad(builder)
    case 'road-opposite-delay':
    case 'road-delayed-catch': return encounterRoad(builder)
    case 'road-time-gap': return durationGap(builder)
    case 'road-recover-delay': return recoverDelay(builder)
    case 'road-equal-arrival': return equalArrival(builder)
    default: throw new Error('Unknown road family ' + row.family)
  }
}
