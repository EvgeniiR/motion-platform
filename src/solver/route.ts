import { divisionText, differenceText, intervalCalculation, signedValue, timeToLevelText, travelText } from './notation'
import { meetingOrdinal } from '../domain/meeting'
import { isLinearRoute, type Question, type Scalar } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { isMeasuredTrain } from '../domain/train'
import { sceneUnits } from '../domain/units'
import { continuousMatch } from './cyclic'
import { separationMoment, type ParticipantPair, type ProofMoment, type RouteEvidence } from './evidence'
import { Contradiction, format, label, type Linear, type Problem, reader, type Solution, type Step, unitName } from './facts'
import { participant, type Interval, type Premises } from './intervals'

type Arrival = Extract<Question, {kind:'arrival'}>
type Pair = Extract<Question, {kind:'firstCoincidence' | 'separation'}>
type Distance = Extract<Question, {kind:'distance' | 'averageSpeed'}>
type Separation = Extract<Question, {kind:'separation'}>
type RelativeQuantity = 'landmarkOffset' | 'separation'

function timeGiven(problem: Problem, value: Scalar) {
  const time = reader(problem)(value, sceneUnits(problem.scene).time).exact()
  if (time.cmp(0) < 0) throw new Contradiction('Время отсчитывается от старта и должно быть неотрицательным.')
  return time
}

function point(problem: Problem, id: string) {
  const actor = problem.scene.actors.find(actor => actor.id === id)
  if (!actor) throw new Contradiction('В вопросе указан отсутствующий участник.')
  return isMeasuredTrain(problem.scene.environment, actor) ? 'правый конец поезда «' + actor.name + '»' : '«' + actor.name + '»'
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
    ...(pair && {participants:{firstId:pair.firstId, secondId:pair.secondId}}),
    ...(target === undefined ? {} : {target:target.toString()})}
}

function stageTitle(start: Rational, end?: Rational) {
  return end ? 'От ' + format(start) + ' до ' + format(end) + ' мин' : 'После ' + format(start) + ' мин'
}

function pathAt(problem: Problem, proof: Premises, question: Distance): Solution {
  const average = question.kind === 'averageSpeed'
  const from = average ? timeGiven(problem, question.fromMinutes) : q(0)
  const time = 'toStageId' in question ? proof.starts.get(question.toStageId)?.time
    : timeGiven(problem, average ? question.toMinutes : question.minutes)
  if (!time) return {status:'unreachable', answer:'Этап, которым заканчивается поездка, не наступит.',
    steps:[{title:'Проверяем конец промежутка', body:'При заданных скоростях и правилах начала этапов участник не достигает указанного события.'}]}
  if (average && time.cmp(from) <= 0) throw new Contradiction('Для средней скорости нужен промежуток положительной длительности.')
  const unit = unitName(problem.scene.unit)
  const figure = average ? evidence(problem, 'averageSpeed', 'Путь с начала промежутка') : evidence(problem, 'path', 'Пройденный путь')
  const steps: Step[] = []
  let total = q(0)
  append(figure.rows, from, total, average ? 'Начало промежутка' : 'Начало пути')
  const moment = momentAt(time, average ? 'Путь за весь промежуток' : 'Пройденный путь')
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
    const endMoment = end.cmp(time) === 0 ? moment : momentAt(end, 'Путь к концу этапа')
    const next = motion.actor.stages[motion.next]
    const event = next && proof.starts.get(next.id)
    if (average && event?.reason && event.time.cmp(end) === 0 && (next.start.kind === 'reaches' || next.start.kind === 'distance'))
      steps.push(event.reason)
    steps.push({title:stageTitle(start, end), moment:endMoment, body:speed.cmp(0) === 0
      ? 'Участник стоит. Пройденный путь остаётся равным ' + format(total) + ' ' + unit + '.'
      : (speed.cmp(0) < 0 ? 'Для пути берём модуль скорости ' + format(speed.abs()) + ' ' + unitName(sceneUnits(problem.scene).rate) + '. ' : '')
        + travelText(speed, elapsed, proof.period) + ' = ' + format(increment) + ' ' + unit + '.'
        + (previous.cmp(0) === 0 ? '' : ' Всего пройдено ' + format(previous) + ' + ' + format(increment) + ' = ' + format(total) + ' ' + unit + '.')})
    append(figure.rows, end, total, endMoment.caption)
    if (end.cmp(time) === 0) break
  }
  if (!steps.length) steps.push({title:'Начало пути', body:'В начальный момент пройденный путь равен нулю при любой начальной координате.', moment})
  if (average) {
    const minutes = time.sub(from)
    const elapsed = minutes.div(proof.period)
    const periodUnit = problem.scene.period === 'hour' ? 'ч' : 'мин'
    const answer = format(total.div(elapsed)) + ' ' + unitName(sceneUnits(problem.scene).rate)
    const duration = (from.cmp(0) === 0 ? '' : format(time) + ' − ' + format(from) + ' = ') + format(minutes) + ' мин'
      + (proof.period.cmp(1) === 0 ? '' : ' = ' + format(elapsed) + ' ' + periodUnit)
    steps.push({title:'Делим весь путь на всё время', moment,
      body:'Время поездки с учётом остановок равно ' + duration + '. Весь путь равен ' + format(total) + ' ' + unit + '. '
        + 'Средняя скорость v = S / t = ' + divisionText(total, elapsed) + ' = ' + answer + '.'})
    return {status:'solved', answer, steps, moment, evidence:figure}
  }
  return {status:'solved', answer:format(total) + ' ' + unit, steps, moment, evidence:figure}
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
    if (!mark) throw new Contradiction('В вопросе указана отсутствующая отметка.')
    const coordinate = reader(problem)(mark.at, sceneUnits(problem.scene).quantity)
    return {
      quantity:'landmarkOffset', name:'Координата относительно отметки «' + mark.label + '»',
      definition:'Вычитаем координату отметки «' + mark.label + '» из координаты участника (' + point(problem, question.actorId) + '). В момент прибытия разность равна нулю.',
      line(interval) {
        const motion = participant(interval, question.actorId)
        return {initial:motion.position.minus(coordinate), rate:motion.rate, rateExpression:signedValue(motion.rate, problem)}
      },
    }
  }
  if (question.firstId === question.secondId) throw new Contradiction('Для сравнения нужны два разных участника.')
  return {
    quantity:'separation', name:'Расстояние между участниками',
    definition:'Вычитаем из координаты второго участника (' + point(problem, question.secondId) + ') координату первого (' + point(problem, question.firstId) + '). Модуль этой разности равен расстоянию.',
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
    append(figure.rows, start.sub(offset.div(perMinute)), q(0), 'Участники поравнялись')
  }
  append(figure.rows, end, figure.quantity === 'separation' ? final.abs() : final, caption)
}

function separationAt(problem: Problem, proof: Premises, question: Separation): Solution {
  const time = timeGiven(problem, question.minutes)
  const route = relativeRoute(problem, question)
  const unit = unitName(problem.scene.unit)
  const figure = evidence(problem, route.quantity, route.name, undefined, question)
  const steps: Step[] = []
  let completeFigure = true
  const caption = 'Расстояние между участниками'
  for (const interval of proof.intervals) {
    const {initial, rate, rateExpression} = route.line(interval)
    const end = interval.end && interval.end.cmp(time) < 0 ? interval.end : time
    const elapsed = end.sub(interval.start)
    const signed = initial.plus(rate.times(elapsed.div(proof.period)))
    if (!initial.terms.size && (!rate.terms.size || elapsed.cmp(0) === 0)) {
      append(figure.rows, interval.start, initial.constant.abs(), 'Начало этапа')
      appendLeg(figure, interval.start, end, initial.constant, rate.constant.div(proof.period), end.cmp(time) === 0 ? caption : 'Смена этапа')
    } else completeFigure = false
    const description = elapsed.cmp(0) === 0 ? 'В начале разность координат равна ' + label(initial, problem) + ' ' + unit + '.'
      : 'Разность скоростей равна ' + rateExpression + ' = ' + signedValue(rate, problem) + ' ' + unitName(sceneUnits(problem.scene).rate)
        + '. Считаем разность координат в конце участка. ' + intervalCalculation(initial, rate, elapsed, proof.period, problem) + ' = ' + label(signed, problem) + ' ' + unit + '.'
    const step: Step = {title:stageTitle(interval.start, end), body:(steps.length ? '' : route.definition + ' ') + description}
    steps.push(step)
    if (end.cmp(time) !== 0) continue
    const value = signed.exact()
    step.body += ' Расстояние равно |' + format(value) + '| = ' + format(value.abs()) + ' ' + unit + '.'
    const moment = separationMoment(time, caption, question, value)
    step.moment = moment
    return {status:'solved', answer:format(value.abs()) + ' ' + unit, steps, moment, ...(completeFigure && {evidence:figure})}
  }
  throw new Contradiction('Для указанного времени отсутствует этап движения.')
}

/** Contacts belong to (start, end]. An arrival requires reaching the mark
 * from outside. For "is at separation d" a matching plateau has no successor. */
function contactTime(problem: Problem, proof: Premises, question: Arrival | Extract<Question, {kind:'firstCoincidence'}>, target: Rational): Solution {
  const route = relativeRoute(problem, question)
  const after = timeGiven(problem, question.afterMinutes)
  const ordinal = meetingOrdinal(question.ordinal)
  const arrival = question.kind === 'arrival'
  const measure = format(target) + ' ' + unitName(problem.scene.unit)
  const event = arrival ? 'Прибытие' : 'Расстояние ' + measure
  const destination = arrival ? problem.scene.landmarks.find(mark => mark.id === question.markId)?.label : undefined
  const figure = evidence(problem, route.quantity, route.name, target, arrival ? undefined : question)
  const steps: Step[] = []
  const levels = target.cmp(0) === 0 ? [q(0)] : [target.mul(-1), target]
  let count = 0
  for (const interval of proof.intervals) {
    if (interval.end && interval.end.cmp(after) <= 0) continue
    const start = interval.start.cmp(after) < 0 ? after : interval.start
    const {initial, rate, rateExpression} = route.line(interval)
    const offset = initial.plus(rate.times(start.sub(interval.start).div(proof.period))).exact()
    const speed = rate.exact()
    const perMinute = speed.div(proof.period)
    const definition = !steps.length ? route.definition + ' ' : ''
    const equation = 'В ' + format(start) + ' мин разность координат равна ' + format(offset) + ' ' + figure.unit + '. '
      + (arrival ? 'Скорость' : 'Разность скоростей') + ' равна ' + rateExpression + (arrival ? '' : ' = ' + signedValue(rate, problem))
      + ' ' + unitName(sceneUnits(problem.scene).rate) + '.'
    const step: Step = {title:stageTitle(start, interval.end), body:definition + equation}
    append(figure.rows, start, shown(route.quantity, offset), start.cmp(after) === 0 ? 'Начало отсчёта событий' : 'Смена этапа')
    steps.push(step)
    if (speed.cmp(0) === 0) {
      if (!arrival && offset.abs().cmp(target) === 0) return continuousMatch(start, steps)
      step.body += arrival && offset.cmp(0) === 0 ? ' Стоянка у отметки не добавляет нового прибытия.'
        : ' Разность остаётся постоянной.'
    } else {
      const contacts = levels.map(level => ({level, time:start.add(level.sub(offset).div(perMinute))}))
        .filter(({time}) => time.cmp(start) > 0 && (!interval.end || time.cmp(interval.end) <= 0))
        .sort((a,b) => a.time.cmp(b.time))
      if (!arrival) step.body += ' Проверяем обе разности: ' + levels.map(format).join(' и ') + ' ' + figure.unit + '.'
      let previous = start
      let previousOffset = offset
      for (const {time, level} of contacts) {
        count++
        const caption = event + ' № ' + count + (destination ? ' к отметке «' + destination + '»' : '')
        const moment = arrival ? momentAt(time, caption, question.markId) : separationMoment(time, caption, question, level)
        appendLeg(figure, previous, time, previousOffset, perMinute, caption)
        const wait = time.sub(start)
        step.body += ' ' + caption + ' через ' + timeToLevelText(level, offset, speed)
          + (proof.period.cmp(1) === 0 ? '' : ' × 60') + ' = ' + format(wait) + ' мин.'
          + (start.cmp(0) === 0 ? '' : ' От начала отсчёта ' + format(start) + ' + ' + format(wait) + ' = ' + format(time) + ' мин.')
        step.moment = moment
        if (count === ordinal) return {status:'solved', answer:format(time) + ' мин от начала', steps, evidence:figure, moment}
        previous = time
        previousOffset = level
      }
      if (!contacts.length) step.body += ' На этом этапе после ' + format(start) + ' мин подходящего момента нет.'
      if (interval.end) appendLeg(figure, previous, interval.end, previousOffset, perMinute, 'Смена этапа')
    }
    if (interval.end && speed.cmp(0) === 0) append(figure.rows, interval.end, shown(route.quantity, offset), 'Смена этапа')
  }
  return {status:'unreachable', answer:event + ' № ' + ordinal + ' после ' + format(after) + ' мин не наступит.', steps}
}

export function routeAnswer(problem: Problem, proof: Premises, question: Arrival | Distance | Separation): Solution {
  if (!isLinearRoute(problem.scene.environment)) throw new Contradiction('Этот вопрос требует линейного маршрута.')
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
