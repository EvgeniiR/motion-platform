import { actorProseName } from '../content/actorProseName'
import { tr } from '../i18n/messages'
import { divisionText, differenceText, intervalCalculation, signedValue, timeToLevelText, travelText } from './notation'
import { meetingOrdinal } from '../domain/meeting'
import { isLinearRoute, sameScalar, type Question, type Scalar } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { isMeasuredTrain } from '../domain/train'
import { sceneUnits, unitConversion } from '../domain/units'
import { continuousMatch } from './cyclic'
import { separationMoment, type ParticipantPair, type ProofMoment, type RouteEvidence } from './evidence'
import { Contradiction, format, label, number, type Linear, type Problem, reader, type Solution, type Step, unitName } from './facts'
import { participant, type Interval, type Premises } from './intervals'
import { travelModel } from './modelTable'

type Arrival = Extract<Question, {kind:'arrival'}>
type Pair = Extract<Question, {kind:'firstCoincidence' | 'separation'}>
type Distance = Extract<Question, {kind:'distance' | 'averageSpeed'}>
type Separation = Extract<Question, {kind:'separation'}>
type RelativeQuantity = 'landmarkOffset' | 'separation'

function timeGiven(problem: Problem, value: Scalar) {
  const time = reader(problem)(value, sceneUnits(problem.scene).time).exact()
  if (time.cmp(0) < 0) throw new Contradiction(tr('Время отсчитывается от старта и должно быть неотрицательным.',
    'Time is measured from the start and must be nonnegative.'))
  return time
}

function point(problem: Problem, id: string) {
  const actor = problem.scene.actors.find(actor => actor.id === id)
  if (!actor) throw new Contradiction(tr('В вопросе указан отсутствующий участник.', 'The participant named in the question is missing.'))
  return isMeasuredTrain(problem.scene.environment, actor) ? tr('правый конец поезда «{{0}}»', 'the right end of {{0}}', actorProseName(actor)) : tr('«{{0}}»', '{{0}}', actorProseName(actor))
}

function momentAt(time: Rational, caption: string, markId?: string): ProofMoment {
  return {minutes:time.toString(), caption, ...(markId === undefined ? {} : {markId})}
}

function append(rows: RouteEvidence['rows'], time: Rational, value: Rational, caption: string) {
  const minutes = time.toString()
  if (rows.at(-1)?.minutes !== minutes) rows.push({minutes, value:value.toString(), caption})
}

function evidence(problem: Problem, quantity: RouteEvidence['quantity'], name: string, target?: Rational, pair?: ParticipantPair): RouteEvidence {
  return {kind:'route', quantity, name, unit:unitName(problem.scene.unit), rows:[],
    ...(problem.scene.environment === 'road' && {construction:[]}),
    ...(pair && {participants:{firstId:pair.firstId, secondId:pair.secondId}}),
    ...(target === undefined ? {} : {target:target.toString()})}
}

function stageTitle(start: Rational, end?: Rational) {
  return end ? tr('От {{0}} до {{1}} мин', 'From {{0}} to {{1}} min', format(start), format(end)) : tr('После {{0}} мин', 'After {{0}} min', format(start))
}

export function travelLegLabel(leg: number) {
  return tr('Участок {{0}}', 'Leg {{0}}', leg)
}

interface PathLeg {
  stageIndex: number
  start: Rational
  end: Rational
  speed: Rational
  distance: Rational
  durationFromDistance: boolean
  moment: ProofMoment
}

function pathAt(problem: Problem, proof: Premises, question: Distance): Solution {
  const average = question.kind === 'averageSpeed'
  const from = average ? timeGiven(problem, question.fromMinutes) : q(0)
  const time = 'toStageId' in question ? proof.starts.get(question.toStageId)?.time
    : timeGiven(problem, average ? question.toMinutes : question.minutes)
  if (!time) return {status:'unreachable', answer:tr('Этап, которым заканчивается поездка, не наступит.', 'The event that ends the journey never occurs.'),
    steps:[{title:tr('Проверяем конец промежутка', 'Check when the interval ends'), body:tr('При заданных скоростях и правилах начала этапов участник не достигает указанного события.',
      'With the given speeds and stage rules, the participant never reaches the specified event.')}]}
  if (average && time.cmp(from) <= 0) throw new Contradiction(tr('Для средней скорости нужен промежуток положительной длительности.',
    'Average speed requires a time interval of positive duration.'))
  const unit = unitName(problem.scene.unit)
  const speedUnit = unitName(sceneUnits(problem.scene).rate)
  const periodUnit = unitName(problem.scene.period === 'hour' ? 'h' : 'min')
  const figure = average ? evidence(problem, 'averageSpeed', tr('Путь с начала промежутка', 'Distance travelled since the start of the interval')) : evidence(problem, 'path', tr('Пройденный путь', 'Distance travelled'))
  let steps: Step[] = []
  const prerequisites: Step[] = []
  const legs: PathLeg[] = []
  let total = q(0)
  append(figure.rows, from, total, average ? tr('Начало промежутка', 'Start of the interval') : tr('Начало пути', 'Start of the journey'))
  const moment = momentAt(time, average ? tr('Путь за весь промежуток', 'Distance travelled over the whole interval') : tr('Пройденный путь', 'Distance travelled'))
  for (const interval of proof.intervals) {
    if (time.cmp(interval.start) <= 0) break
    if (interval.end && interval.end.cmp(from) <= 0) continue
    const start = interval.start.cmp(from) < 0 ? from : interval.start
    const end = interval.end && interval.end.cmp(time) < 0 ? interval.end : time
    const elapsed = end.sub(start)
    const motion = participant(interval, question.actorId)
    const speed = motion.rate.exact()
    const increment = speed.abs().mul(elapsed).div(proof.period)
    const previous = total
    total = total.add(increment)
    const endMoment = end.cmp(time) === 0 ? moment : momentAt(end, tr('Путь к концу этапа', 'Distance travelled by the end of the stage'))
    const next = motion.actor.stages[motion.next]
    const event = next && proof.starts.get(next.id)
    const timedByTravel = average && event?.reason && event.time.cmp(end) === 0 && (next.start.kind === 'reaches' || next.start.kind === 'distance')
    // A traveller reaching their own landmark gives both the distance of this leg and its duration.
    // Clipped intervals and events triggered by somebody else still need the displacement calculation below.
    const fullLeg = timedByTravel && 'actorId' in next.start && next.start.actorId === motion.actor.id && start.cmp(interval.start) === 0
    // Other participants can change at an intermediate solver boundary.
    // Keep the traveller's own constant-speed stage together in the model.
    const prior = legs.at(-1)
    const sameStage = prior && prior.stageIndex === motion.next && prior.speed.cmp(speed) === 0
    const legStart = sameStage ? prior.start : start
    const active = motion.actor.stages[motion.next - 1]
    const activeStart = active && proof.starts.get(active.id)?.time
    if (sameStage) legs.pop()
    legs.push({
      stageIndex:motion.next, start:legStart, end, speed, distance:sameStage ? prior.distance.add(increment) : increment,
      durationFromDistance:Boolean(fullLeg && activeStart && legStart.cmp(activeStart) === 0),
      moment: fullLeg ? event.reason!.moment ?? endMoment : endMoment,
    })
    if (fullLeg) {
      const calculation = divisionText(increment,speed.abs())+(proof.period.cmp(1) === 0 ? '' : ' × 60')
      let body = tr('На участок длиной {{0}} {{1}} при скорости {{2}} {{3}} ушло {{4}} = {{5}} мин.',
        'At {{2}} {{3}}, the {{0}} {{1}} leg takes {{4}} = {{5}} min.',format(increment),unit,format(speed.abs()),unitName(sceneUnits(problem.scene).rate),calculation,format(elapsed))
      if (start.cmp(0) !== 0) body += tr(' От начала отсчёта прошло {{0}} + {{1}} = {{2}} мин.', ' The time from the start is {{0}} + {{1}} = {{2}} min.',format(start),format(elapsed),format(end))
      if (previous.cmp(0) !== 0) body += tr(' Всего пройдено {{0}} + {{1}} = {{2}} {{3}}.', ' The total distance is {{0}} + {{1}} = {{2}} {{3}}.',format(previous),format(increment),format(total),unit)
      steps.push({...event.reason!,body})
      figure.construction?.push(body)
      append(figure.rows,end,total,endMoment.caption)
      continue
    }
    if (timedByTravel) {
      steps.push(event.reason!)
      prerequisites.push(event.reason!)
    }
    if (figure.construction) {
      const perMinute = speed.abs().div(proof.period)
      const conversion = proof.period.cmp(1) === 0 ? '' : tr(' Скорость {{0}} {{1}} соответствует {{2}} {{3}}/мин.', ' A speed of {{0}} {{1}} gives {{2}} {{3}}/min.',format(speed.abs()),unitName(sceneUnits(problem.scene).rate),format(perMinute),unit)
      const segment = speed.cmp(0) === 0
        ? tr('От {{0}} до {{1}} мин остановка: путь остаётся {{2}} {{3}}.', 'From {{0}} to {{1}} min the traveller is stationary. The distance stays at {{2}} {{3}}.',format(start),format(end),format(total),unit)
        : tr('На участке {{0}}–{{1}} мин начинаем с {{2}} {{3}}.{{4}} За {{5}} мин получаем {{2}} + {{6}} × {{5}} = {{7}} {{3}}.',
          'The {{0}}–{{1}} min leg starts at {{2}} {{3}} of distance travelled.{{4}} Over {{5}} min the distance rises to {{2}} + {{6}} × {{5}} = {{7}} {{3}}.',format(start),format(end),format(previous),unit,conversion,format(elapsed),format(perMinute),format(total))
      figure.construction.push((timedByTravel ? event.reason!.body+' ' : '')+segment)
    }
    steps.push({title:stageTitle(start, end), moment:endMoment, body:speed.cmp(0) === 0
      ? tr('Во время остановки путь не увеличивается. Всего к этому моменту пройдено {{0}} {{1}}.',
        'No distance is covered during the stop. The total so far is {{0}} {{1}}.',
        format(total), unit)
      : (speed.cmp(0) < 0 ? tr('Для пути берём модуль скорости {{0}} {{1}}. ',
        'To calculate distance, use the magnitude of the velocity, {{0}} {{1}}. ',
        format(speed.abs()), unitName(sceneUnits(problem.scene).rate)) : '')
        + travelText(speed, elapsed, proof.period) + ' = ' + format(increment) + ' ' + unit + '.'
        + (previous.cmp(0) === 0 ? '' : tr(' Всего пройдено {{0}} + {{1}} = {{2}} {{3}}.',
          ' The total distance is {{0}} + {{1}} = {{2}} {{3}}.',
          format(previous), format(increment), format(total), unit))})
    append(figure.rows, end, total, endMoment.caption)
    if (end.cmp(time) === 0) break
  }
  if (!steps.length) steps.push({title:tr('Начало пути', 'Start of the journey'), body:tr('В начальный момент пройденный путь равен нулю при любой начальной координате.',
    'At the start, the distance travelled is zero for any initial position.'), moment})
  const minutes = time.sub(from)
  const elapsed = minutes.div(proof.period)
  const pathSum = legs.map(leg => format(leg.distance)).join(' + ')
  const timeSum = legs.map(leg => format(leg.end.sub(leg.start).div(proof.period))).join(' + ')
  const showSums = legs.length >= 2 && legs.length <= 4
  if (legs.length > 1) {
    let movingLegs = 0
    const rows = legs.map(leg => {
      const speed = leg.speed.abs()
      const legMinutes = leg.end.sub(leg.start)
      const duration = legMinutes.div(proof.period)
      const stopped = speed.cmp(0) === 0
      const path = format(leg.distance)
      const durationText = leg.durationFromDistance ? divisionText(leg.distance, speed) + ' = ' + format(duration)
        : stopped && proof.period.cmp(1) !== 0
          ? tr('{{0}} мин = {{1}} {{2}}', '{{0}} min = {{1}} {{2}}',format(legMinutes),format(duration),periodUnit)
          : format(duration)
      return {
        label: leg.stageIndex === 0 ? tr('Ожидание старта', 'Wait before departure')
          : stopped ? tr('Остановка', 'Stop') : travelLegLabel(++movingLegs),
        values:[
          format(speed),
          stopped || leg.durationFromDistance ? path : format(speed) + ' × ' + format(duration) + ' = ' + path,
          durationText,
        ],
        moment:leg.moment,
      }
    })
    const model = travelModel([...rows, {
      label:tr('Итого', 'Total'), values:['—', format(total), format(elapsed)], total:true,
    }], speedUnit, unit, periodUnit, tr('Участок', 'Leg'))
    // The plot still explains how to construct its cumulative readings.
    figure.construction ??= steps.map(step => step.body)
    const source = problem.scene.environment === 'river'
      ? tr('Берём скорость относительно берега.', 'Use the speed relative to the bank.') : ''
    const signed = legs.some(leg => leg.speed.cmp(0) < 0)
      ? tr('Для пути берём модуль скорости.', 'Use the magnitude of the velocity for distance travelled.') : ''
    const waiting = average && legs.some(leg => leg.speed.cmp(0) === 0)
      ? tr('Остановка добавляет время и не меняет пройденный путь.', 'A stop adds time without changing the distance travelled.') : ''
    const byDistance = legs.some(leg => leg.durationFromDistance)
      ? tr('Чтобы найти время на участке, делим его длину на скорость.',
        'Divide a leg’s distance by its speed to find its duration.') : ''
    const byTime = legs.some(leg => !leg.durationFromDistance && leg.speed.cmp(0) !== 0)
      ? tr('Чтобы найти путь за известное время, умножаем скорость на длительность.',
        'Multiply speed by the given duration to find distance travelled.') : ''
    steps = [...prerequisites, {
      title:tr('Путь и время по участкам', 'Distance and time by leg'),
      body:[source, signed, byDistance, byTime, waiting].filter(Boolean).join(' '),
      model,
    }]
  }
  if (average) {
    const speed = total.div(elapsed)
    const answer = format(speed) + ' ' + speedUnit
    const duration = tr('{{0}}{{1}} мин{{2}}',
      '{{0}}{{1}} min{{2}}',
      (from.cmp(0) === 0 ? '' : format(time) + ' − ' + format(from) + ' = '), format(minutes), (proof.period.cmp(1) === 0 ? '' : ' = ' + format(elapsed) + ' ' + periodUnit))
    const totals = showSums
      ? tr('Весь путь равен {{0}} = {{1}} {{2}}. Всё время равно {{3}} = {{4}} {{5}}.',
        'The total distance is {{0}} = {{1}} {{2}}. The total time is {{3}} = {{4}} {{5}}.',
        pathSum, format(total), unit, timeSum, format(elapsed), periodUnit)
      : tr('Время поездки равно {{0}}. Весь путь равен {{1}} {{2}}.',
        'The journey takes {{0}}. The total distance is {{1}} {{2}}.',duration,format(total),unit)
    steps.push({
      title:tr('Делим весь путь на всё время', 'Divide the total distance by the total time'), moment,
      body:totals + ' ' + tr('Средняя скорость v = S / t = {{0}} = {{1}}.',
        'The average speed is v = S / t = {{0}} = {{1}}.',divisionText(total, elapsed),answer),
    })
    figure.construction?.push(tr('Между первой и последней точками пройдено {{0}} {{1}} за {{2}}. Средняя скорость равна {{3}} = {{4}}.',
      'Between the first and last points the traveller covered {{0}} {{1}} in {{2}}. The average speed is {{3}} = {{4}}.',format(total),unit,duration,divisionText(total,elapsed),answer))
    return {status:'solved', answerKey:speed.toString(), answer, steps, moment, evidence:figure}
  }
  if (legs.length > 1) steps.push({
    title:tr('Складываем пути', 'Add the distances'), moment,
    body:tr('Складываем пройденные расстояния из всех участков. Весь путь равен {{0}} {{1}}.',
      'Add the distance travelled on each leg. The total distance is {{0}} {{1}}.',
      (showSums ? pathSum + ' = ' : '') + format(total),unit),
  })
  return {status:'solved', answerKey:total.toString(), answer:format(total) + ' ' + unit, steps, moment, evidence:figure}
}

interface RelativeRoute {
  quantity: RelativeQuantity
  name: string
  definition: string
  line(interval: Interval): {initial:Linear; rate:Linear; rateExpression:string}
}

/** Subtract affine coordinates and velocities before requesting a number. A
 * common unknown drift, or an arbitrary origin for both coordinates, cancels. */
function relativeRoute(problem: Problem, question: Arrival | Pair): RelativeRoute {
  if (question.kind === 'arrival') {
    const mark = problem.scene.landmarks.find(mark => mark.id === question.markId)
    if (!mark) throw new Contradiction(tr('В вопросе указана отсутствующая отметка.', 'The landmark named in the question is missing.'))
    const coordinate = reader(problem)(mark.at, sceneUnits(problem.scene).quantity)
    return {
      quantity:'landmarkOffset', name:tr('Координата относительно отметки «{{0}}»', 'Position relative to landmark {{0}}', mark.label),
      definition:tr('Вычитаем координату отметки «{{0}}» из координаты участника ({{1}}). В момент прибытия разность равна нулю.',
        'Subtract the coordinate of landmark {{0}} from the position of {{1}}. The difference is zero on arrival.',
        mark.label, point(problem, question.actorId)),
      line(interval) {
        const motion = participant(interval, question.actorId)
        return {initial:motion.position.minus(coordinate), rate:motion.rate, rateExpression:signedValue(motion.rate, problem)}
      },
    }
  }
  if (question.firstId === question.secondId) throw new Contradiction(tr('Для сравнения нужны два разных участника.', 'This comparison requires two different participants.'))
  return {
    quantity:'separation', name:tr('Расстояние между участниками', 'Distance between the participants'),
    definition:tr('Вычитаем из координаты второго участника ({{0}}) координату первого ({{1}}). Модуль этой разности равен расстоянию.',
      'Subtract the position of {{1}} from the position of {{0}}. The absolute value of the difference is the distance between them.',
      point(problem, question.secondId), point(problem, question.firstId)),
    line(interval) {
      const a = participant(interval, question.firstId), b = participant(interval, question.secondId)
      return {initial:b.position.minus(a.position), rate:b.rate.minus(a.rate),
        rateExpression:differenceText(b.rate, a.rate, problem)}
    },
  }
}

function shown(quantity: RelativeQuantity, signed: Rational) {
  return quantity === 'separation' ? signed.abs() : signed
}

/** |x₂−x₁| has an additional corner even when neither actor changes speed. */
function appendLeg(figure: RouteEvidence, start: Rational, end: Rational, offset: Rational, perMinute: Rational, caption: string) {
  const final = offset.add(perMinute.mul(end.sub(start)))
  if (figure.quantity === 'separation' && offset.cmp(0) * final.cmp(0) < 0) {
    append(figure.rows, start.sub(offset.div(perMinute)), q(0), tr('Участники поравнялись', 'The participants are level'))
  }
  append(figure.rows, end, figure.quantity === 'separation' ? final.abs() : final, caption)
}

function relativeSegment(problem:Problem, figure:RouteEvidence, start:Rational, signed:Rational, rate:Rational, expression:string, period:Rational) {
  if (!figure.construction) return
  const slope = rate.div(period), f = (v:Rational) => format(v).replace(/^-/, '−')
  const scale = period.cmp(1) === 0 ? '' : tr(' Это {{0}} {{1}}/мин.', ' This is {{0}} {{1}}/min.',f(slope),figure.unit)
  const base = start.cmp(0) === 0 ? 't' : '(t − '+f(start)+')'
  const variable = (slope.abs().cmp(1) === 0 ? '' : f(slope.abs())+' × ')+base
  const line = slope.cmp(0) === 0 ? f(signed) : signed.cmp(0) === 0 ? (slope.cmp(0) < 0 ? '−' : '')+variable : f(signed)+(slope.cmp(0) < 0 ? ' − ' : ' + ')+variable
  const ordinate = figure.quantity === 'separation' ? '|'+line+'|' : line
  const displayed = expression === f(rate) ? expression : expression+' = '+f(rate)
  figure.construction.push(tr('В {{0}} мин разность координат равна {{1}} {{2}}. Её изменение задаёт скорость {{3}} {{4}}.{{5}} На этом участке при t в минутах имеем y = {{6}}.',
    'At {{0}} min the signed position difference is {{1}} {{2}}. Its rate of change is {{3}} {{4}}.{{5}} On this leg, with t in minutes, y = {{6}}.',f(start),f(signed),figure.unit,displayed,unitName(sceneUnits(problem.scene).rate),scale,ordinate))
}

/** Captions describe the participants in this question at an actual boundary of their route. */
function routeBoundary(problem:Problem, proof:Premises, index:number, ids:string[]):string {
  const interval = proof.intervals[index], previous = proof.intervals[index-1]
  if (!interval) return tr('Конец участка','End of leg')
  if (!previous) {
    const starts = ids.map(id => participant(interval,id))
    const settingOut = starts.every(m => m.next > 0 && (m.rate.terms.size || m.rate.constant.cmp(0) !== 0))
    if (!settingOut) return tr('Начало отсчёта времени','Time zero')
    const first = starts[0]
    if (starts.length > 1) {
      const difference = first.position.minus(starts[1].position)
      return !difference.terms.size && difference.constant.cmp(0) === 0
        ? tr('В одной точке','At the same point') : tr('Одновременный старт','Both set off')
    }
    const locations = problem.scene.landmarks.filter(m => sameScalar(m.at,first.actor.initial))
    return tr('Отправление','Departure')+(locations.length === 1 ? ' · '+locations[0].label : '')
  }
  const changes = ids.flatMap(id => {
    const current = participant(interval,id), prior = participant(previous,id)
    if (current.next === prior.next || current.rate.terms.size || prior.rate.terms.size) return []
    const now = current.rate.constant, before = prior.rate.constant
    if (now.cmp(before) === 0) return []
    const lastStage = current.actor.stages[current.next-1]?.start
    const priorStage = prior.actor.stages[prior.next-1]?.start
    const marked = (lastStage?.kind === 'reaches' && lastStage.actorId === id) ? lastStage :
      (before.cmp(0) === 0 && priorStage?.kind === 'reaches' && priorStage.actorId === id) ? priorStage : undefined
    const place = marked && problem.scene.landmarks.find(m => m.id === marked.markId)?.label
    let action:string
    if (now.cmp(0) === 0) action = tr('Начало остановки','Stop begins')
    else {
      // A moored or resting interval can separate two opposite directions.
      let was = prior.rate
      for (let i = index-2; i >= 0 && !was.terms.size && was.constant.cmp(0) === 0; i--)
        was = participant(proof.intervals[i],id).rate
      if (!was.terms.size && was.constant.cmp(0)*now.cmp(0) < 0) action = tr('Начало обратного пути','Return journey begins')
      else if (before.cmp(0) === 0) action = prior.next ? tr('Конец остановки','Stop ends') : tr('Отправление','Departure')
      else action = tr('Изменение скорости','Speed changes')
    }
    return [(ids.length > 1 ? actorProseName(current.actor,'start')+' · ' : '')+action+(place ? ' · '+place : '')]
  })
  return changes.length ? changes.join(' / ') : tr('Конец участка','End of leg')
}

function contactCaption(count:number, arrival:boolean, destination:string|undefined, target:Rational, measure:string, returning:boolean) {
  if (arrival) {
    if (returning) {
      const order = count === 1 ? tr('Первое возвращение','First return') : count === 2 ? tr('Второе возвращение','Second return') : tr('{{0}}-е возвращение','Return {{0}}',count)
      return order+(destination ? ' · '+destination : '')
    }
    const order = count === 1 ? tr('Первое прибытие','First arrival') : count === 2
      ? tr('Второе прибытие','Second arrival') : tr('{{0}}-е прибытие','Arrival {{0}}',count)
    return order+(destination ? ' · '+destination : '')
  }
  if (target.cmp(0) === 0) return count === 1 ? tr('Первая встреча','First meeting') : count === 2
    ? tr('Вторая встреча','Second meeting') : tr('{{0}}-я встреча','Meeting {{0}}',count)
  if (count === 1) return tr('Расстояние впервые равно {{0}}','The gap first reaches {{0}}',measure)
  if (count === 2) return tr('Расстояние во второй раз равно {{0}}','The gap reaches {{0}} for the second time',measure)
  return tr('Расстояние равно {{0}} в {{1}}-й раз','The gap reaches {{0}} again ({{1}} times in all)',measure,count)
}

function separationAt(problem: Problem, proof: Premises, question: Separation): Solution {
  const time = timeGiven(problem, question.minutes)
  const route = relativeRoute(problem, question)
  const unit = unitName(problem.scene.unit)
  const figure = evidence(problem, route.quantity, route.name, undefined, question)
  const steps: Step[] = []
  let completeFigure = true
  const caption = tr('Расстояние между участниками', 'Distance between the participants')
  const ids = [question.firstId,question.secondId]
  for (const [index,interval] of proof.intervals.entries()) {
    const {initial, rate, rateExpression} = route.line(interval)
    const end = interval.end && interval.end.cmp(time) < 0 ? interval.end : time
    const elapsed = end.sub(interval.start)
    const signed = initial.plus(rate.times(elapsed.div(proof.period)))
    if (!initial.terms.size && (!rate.terms.size || elapsed.cmp(0) === 0)) {
      if (!rate.terms.size) relativeSegment(problem,figure,interval.start,initial.constant,rate.constant,rateExpression,proof.period)
      append(figure.rows, interval.start, initial.constant.abs(), routeBoundary(problem,proof,index,ids))
      appendLeg(figure, interval.start, end, initial.constant, rate.constant.div(proof.period), end.cmp(time) === 0 ? caption : routeBoundary(problem,proof,index+1,ids))
    } else completeFigure = false
    const description = elapsed.cmp(0) === 0 ? tr('В начале разность координат равна {{0}} {{1}}.',
      'At the start, the difference in position is {{0}} {{1}}.',
      label(initial, problem), unit)
      : tr('Разность скоростей по оси координат равна {{0}} = {{1}} {{2}}. Считаем разность координат в конце участка. {{3}} = {{4}} {{5}}.',
        'The difference in velocity is {{0}} = {{1}} {{2}}. Calculate the difference in position at the end of the leg. {{3}} = {{4}} {{5}}.',
        rateExpression, signedValue(rate, problem), unitName(sceneUnits(problem.scene).rate), intervalCalculation(initial, rate, elapsed, proof.period, problem), label(signed, problem), unit)
    const step: Step = {title:stageTitle(interval.start, end), body:(steps.length ? '' : route.definition + ' ') + description}
    steps.push(step)
    if (end.cmp(time) !== 0) continue
    const value = signed.exact()
    figure.construction?.push(tr('Подставляем время {{0}} мин в формулу этого участка. Расстояние равно {{1}} {{2}}.', 'Substitute {{0}} min into the formula for this leg. The separation is {{1}} {{2}}.',format(time),format(value.abs()),unit))
    step.body += tr(' Расстояние равно |{{0}}| = {{1}} {{2}}.',
      ' The distance is |{{0}}| = {{1}} {{2}}.',
      format(value), format(value.abs()), unit)
    const moment = separationMoment(time, caption, question, value)
    step.moment = moment
    return {status:'solved', answerKey:value.abs().toString(), answer:format(value.abs()) + ' ' + unit, steps, moment, ...(completeFigure && {evidence:figure})}
  }
  throw new Contradiction(tr('Для указанного времени отсутствует этап движения.',
    'There is no stage of motion at the specified time.'))
}

/** Contacts belong to (start, end]. An arrival requires reaching the mark
 * from outside. For "is at separation d" a matching plateau has no successor. */
function contactTime(problem: Problem, proof: Premises, question: Arrival | Extract<Question, {kind:'firstCoincidence'}>, target: Rational): Solution {
  const route = relativeRoute(problem, question)
  const after = timeGiven(problem, question.afterMinutes)
  const ordinal = meetingOrdinal(question.ordinal)
  const arrival = question.kind === 'arrival'
  const measure = format(target) + ' ' + unitName(problem.scene.unit)
  const event = arrival ? tr('Прибытие', 'Arrival') : tr('Расстояние {{0}}', 'Separation of {{0}}', measure)
  const destination = arrival ? problem.scene.landmarks.find(mark => mark.id === question.markId) : undefined
  const home = arrival && problem.scene.actors.find(actor => actor.id === question.actorId)?.initial
  const returning = !!destination && !!home && sameScalar(destination.at,home)
  const figure = evidence(problem, route.quantity, route.name, target, arrival ? undefined : question)
  if (figure.construction) {
    if (arrival && after.cmp(0) === 0) {
      const mark = problem.scene.landmarks.find(m => m.id === question.markId)!
      const actor = problem.scene.actors.find(a => a.id === question.actorId)!
      const read = reader(problem), origin = read(actor.initial,problem.scene.unit), coordinate = read(mark.at,problem.scene.unit)
      if (!origin.terms.size && !coordinate.terms.size) figure.construction.push(tr('В начале положение относительно отметки равно {{0}} − ({{1}}) = {{2}} {{3}}. Прибытию соответствует уровень y = 0.',
        'Initially the position relative to the landmark is {{0}} − ({{1}}) = {{2}} {{3}}. An arrival occurs when the line reaches y = 0 after being away from that level.',format(origin.constant),format(coordinate.constant),format(origin.constant.sub(coordinate.constant)),figure.unit))
    } else if (!arrival && typeof question.separation === 'object' && 'param' in question.separation) {
      const id = question.separation.param, stated = problem.parameters.find(p => p.id === id)
      if (stated?.value && unitConversion(stated.unit,problem.scene.unit)?.cmp(1) !== 0) figure.construction.push(tr('Переводим заданное расстояние в единицу измерения графика и таблицы: {{0}} {{1}} = {{2}} {{3}}.', 'Convert the required separation into the unit used here: {{0}} {{1}} = {{2}} {{3}}.',format(stated.value),unitName(stated.unit),format(target),figure.unit))
    }
  }
  const steps: Step[] = []
  const levels = target.cmp(0) === 0 ? [q(0)] : [target.mul(-1), target]
  const ids = arrival ? [question.actorId] : [question.firstId,question.secondId]
  let count = 0
  for (const [index,interval] of proof.intervals.entries()) {
    if (interval.end && interval.end.cmp(after) <= 0) continue
    const start = interval.start.cmp(after) < 0 ? after : interval.start
    const {initial, rate, rateExpression} = route.line(interval)
    const offset = initial.plus(rate.times(start.sub(interval.start).div(proof.period))).exact()
    const speed = rate.exact()
    const perMinute = speed.div(proof.period)
    let conversion = ''
    if (arrival && problem.scene.environment === 'road') {
      const motion = participant(interval,question.actorId), command = motion.actor.stages[motion.next-1]?.rate
      if (command && typeof command === 'object' && 'param' in command) {
        const given = problem.parameters.find(p => p.id === command.param), unit = sceneUnits(problem.scene).rate
        if (given?.value && unitConversion(given.unit,unit)?.cmp(1) !== 0) conversion = format(given.value)+' '+unitName(given.unit)+' = '+format(speed)+' '+unitName(unit)+'. '
      }
    }
    if (conversion) figure.construction?.push(conversion.trim())
    relativeSegment(problem,figure,start,offset,speed,rateExpression,proof.period)
    const definition = (!steps.length ? route.definition + ' ' : '') + conversion
    const equation = tr('В {{0}} мин разность координат равна {{1}} {{2}}. {{3}} равна {{4}}{{5}} {{6}}.',
      'At {{0}} min, the difference in position is {{1}} {{2}}. {{3}} is {{4}}{{5}} {{6}}.',
      format(start), format(offset), figure.unit, (arrival ? tr('Скорость по оси координат', 'The velocity along the axis') : tr('Разность скоростей по оси координат', 'The difference in velocity along the axis')), rateExpression, (arrival ? '' : ' = ' + signedValue(rate, problem)), unitName(sceneUnits(problem.scene).rate))
    const step: Step = {title:stageTitle(start, interval.end), body:definition + equation}
    append(figure.rows, start, shown(route.quantity, offset), after.cmp(0) > 0 && start.cmp(after) === 0
      ? tr('Ищем только после {{0}} мин','Only times after {{0}} min count',format(after)) : routeBoundary(problem,proof,index,ids))
    steps.push(step)
    if (speed.cmp(0) === 0) {
      if (!arrival && offset.abs().cmp(target) === 0) return continuousMatch(start, steps)
      step.body += arrival && offset.cmp(0) === 0 ? tr(' Стоянка у отметки не добавляет нового прибытия.',
        ' Waiting at the landmark does not count as another arrival.')
        : tr(' Разность остаётся постоянной.', ' The difference stays constant.')
    } else {
      const contacts = levels.map(level => ({level, time:start.add(level.sub(offset).div(perMinute))}))
        .filter(({time}) => time.cmp(start) > 0 && (!interval.end || time.cmp(interval.end) <= 0))
        .sort((a,b) => a.time.cmp(b.time))
      if (!arrival) step.body += tr(' Проверяем обе разности: {{0}} {{1}}.',
        ' Check the possible signed differences, {{0}} {{1}}.',
        levels.map(format).join(tr(' и ', ' and ')), figure.unit)
      let previous = start
      let previousOffset = offset
      for (const {time, level} of contacts) {
        count++
        const caption = contactCaption(count,arrival,destination?.label,target,measure,returning)
        const moment = arrival ? momentAt(time, caption, question.markId) : separationMoment(time, caption, question, level)
        appendLeg(figure, previous, time, previousOffset, perMinute, caption)
        const wait = time.sub(start)
        if (figure.construction) {
          const toLevel = level.sub(offset).abs(), division = divisionText(toLevel,perMinute.abs())
          const clock = start.cmp(0) === 0 ? '' : tr(' По часам {{0}} + {{1}} = {{2}} мин.', ' On the time axis this is {{0}} + {{1}} = {{2}} min.',format(start),format(wait),format(time))
          figure.construction.push(tr('До уровня {{0}} {{1}} остаётся изменение на {{2}} {{1}}. От начала участка до этого значения пройдёт {{3}} = {{4}} мин.',
            'To reach level {{0}} {{1}}, the signed difference must change by {{2}} {{1}}. Reaching it takes {{3}} = {{4}} min from the start of this leg.',format(target),figure.unit,format(toLevel),division,format(wait))+clock)
        }
        step.body += tr(' {{0}}. От начала участка до этого момента пройдёт {{1}}{{2}} = {{3}} мин.{{4}}',
          ' {{0}}. This is {{1}}{{2}} = {{3}} min after the start of the leg.{{4}}',
          caption, timeToLevelText(level, offset, speed), (proof.period.cmp(1) === 0 ? '' : ' × 60'), format(wait), (start.cmp(0) === 0 ? '' : tr(' От начала отсчёта {{0}} + {{1}} = {{2}} мин.',
            ' The time from the start is {{0}} + {{1}} = {{2}} min.',
            format(start), format(wait), format(time))))
        step.moment = moment
        if (!arrival && count === 1 && ordinal === 1 && offset.cmp(0) === 0 && steps.length === 1 && start.cmp(0) === 0 && target.cmp(0) > 0) {
          const stated = question.separation
          const source = stated && typeof stated === 'object' && 'param' in stated && problem.parameters.find(p => p.id === stated.param)
          const conversion = source && source.value && unitConversion(source.unit,problem.scene.unit)?.cmp(1) !== 0
            ? format(source.value) + ' ' + unitName(source.unit) + ' = ' + measure + '. ' : ''
          step.title = tr('Когда расстояние достигнет {{0}}', 'When the separation reaches {{0}}', measure)
          step.body = tr('Участники начинают в одной точке. Разность их скоростей равна {{0}} = {{1}} {{2}}. Расстояние растёт со скоростью {{3}} {{2}}. ',
            'The travellers start at the same point. Their velocity difference is {{0}} = {{1}} {{2}}, so the separation grows at {{3}} {{2}}. ',rateExpression,signedValue(rate,problem),unitName(sceneUnits(problem.scene).rate),format(speed.abs()))
            + conversion + tr('Делим заданное расстояние на скорость его увеличения: {{0}} = {{1}} {{2}}{{3}}.', 'Divide the required separation by the rate at which it grows: {{0}} = {{1}} {{2}}{{3}}.',divisionText(target,speed.abs()),format(wait.div(proof.period)),unitName(problem.scene.period === 'hour' ? 'h' : 'min'),proof.period.cmp(1) === 0 ? '' : ' = ' + format(wait) + ' ' + unitName('min'))
        }
        if (count === ordinal) return {status:'solved', answerKey:time.toString(), answer:tr('{{0}} мин от начала', '{{0}} min from the start', format(time)), steps, evidence:figure, moment}
        previous = time
        previousOffset = level
      }
      if (!contacts.length) step.body += tr(' На этом этапе после {{0}} мин подходящего момента нет.',
        ' There is no matching time on this leg after {{0}} min.',
        format(start))
      if (arrival && interval.end && problem.scene.environment === 'road') {
        const endOffset = offset.add(perMinute.mul(interval.end.sub(start)))
        step.body += tr(' Положение относительно отметки к концу этапа вычисляем по скорости. {{0}} = {{1}} {{2}}.', 'Use the velocity to find the position relative to the landmark at the end of the stage. {{0}} = {{1}} {{2}}.',intervalCalculation(number(offset),rate,interval.end.sub(start),proof.period,problem),format(endOffset),figure.unit)
      }
      if (interval.end) appendLeg(figure, previous, interval.end, previousOffset, perMinute, routeBoundary(problem,proof,index+1,ids))
    }
    if (interval.end && speed.cmp(0) === 0) append(figure.rows, interval.end, shown(route.quantity, offset), routeBoundary(problem,proof,index+1,ids))
  }
  return {status:'unreachable', answer:tr('{{0}} № {{1}} после {{2}} мин не наступит.',
    '{{0}} #{{1}} never occurs after {{2}} min.',
    event, ordinal, format(after)), steps}
}

export function routeAnswer(problem: Problem, proof: Premises, question: Arrival | Distance | Separation): Solution {
  if (!isLinearRoute(problem.scene.environment)) throw new Contradiction(tr('Этот вопрос требует линейного маршрута.', 'This question requires a linear route.'))
  switch (question.kind) {
    case 'arrival': return contactTime(problem, proof, question, q(0))
    case 'averageSpeed':
    case 'distance': return pathAt(problem, proof, question)
    case 'separation': return separationAt(problem, proof, question)
  }
}

export function linearSeparationTime(problem: Problem, proof: Premises, question: Extract<Question, {kind:'firstCoincidence'}>, target: Rational) {
  return contactTime(problem, proof, question, target)
}
