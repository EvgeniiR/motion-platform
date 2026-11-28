import { isMeasuredTrain, trainLeftEnd } from '../domain/train'
import type { Question } from '../domain/model'
import type { Rational } from '../domain/rational'
import { Contradiction, format, reader, unitName, type Linear, type Problem, type Solution, type Step } from './facts'
import type { Premises } from './intervals'
import type { TrainEvidence } from './evidence'

type Passage = Extract<Question, {kind:'trainPassage'}>
type Direction = 1 | -1
interface Attempt {direction: Direction; armed?: boolean; contact?: Rational}
interface Completion {direction: Direction; entry: Rational; exit: Rational}

/** In directed coordinates the leading end enters at 0 and the trailing end
 * clears at distance span + length. Falling below zero withdraws the whole
 * train. Remaining on the boundary during a stop preserves the contact time.
 */
function advance(attempt: Attempt, start: Rational, end: Rational | undefined, progress: Rational,
  velocity: Rational, travel: Rational): Completion | undefined {
  attempt.armed ??= progress.cmp(0) <= 0
  if (attempt.armed && progress.cmp(0) === 0) attempt.contact ??= start
  const until = end?.sub(start)
  if (velocity.cmp(0) < 0) {
    if (!until || progress.add(velocity.mul(until)).cmp(0) < 0) {
      attempt.armed = true
      attempt.contact = undefined
    }
    return
  }
  if (velocity.cmp(0) === 0) return
  if (progress.cmp(0) < 0) {
    const toEntry = progress.mul(-1).div(velocity)
    if (until && toEntry.cmp(until) > 0) return
    attempt.contact = start.add(toEntry)
  }
  if (!attempt.contact) return
  const toExit = travel.sub(progress).div(velocity)
  if (toExit.cmp(0) < 0 || (until && toExit.cmp(until) > 0)) return
  return {direction: attempt.direction, entry: attempt.contact, exit: start.add(toExit)}
}

function worked(problem: Problem, proof: Premises, passage: Passage, mark: Linear,
  span: Rational, length: Rational, result: Completion): Solution {
  const {entry, exit, direction} = result
  const unit = unitName(problem.scene.unit)
  const elapsed = exit.sub(entry)
  const seconds = elapsed.mul(60)
  const answer = format(seconds) + ' с (' + format(elapsed) + ' мин)'
  const entryName = problem.scene.landmarks.find(m => m.id === passage.entryMarkId)!.label
  const exitName = problem.scene.landmarks.find(m => m.id === passage.exitMarkId)!.label
  const oneMark = passage.entryMarkId === passage.exitMarkId
  const entryMoment = {minutes:entry.toString(), markId:passage.entryMarkId, caption:'Поезд достиг отметки «' + entryName + '»'}
  const exitMoment = {minutes:exit.toString(), markId:passage.exitMarkId, caption:'Поезд освободил отметку «' + exitName + '»'}
  const origin = mark.terms.size ? 'entry' : 'scene'
  const rows: TrainEvidence['rows'] = []
  const steps: Step[] = [{
    title: 'Каким концом поезд входит', moment:entryMoment,
    body: (direction === 1 ? 'Поезд идёт вправо. Правый конец' : 'Поезд идёт влево. Левый конец') +
      ' достигает отметки «' + entryName + '» в ' + format(entry) + ' мин. Прохождение заканчивается, когда другой конец достигает ' +
      (oneMark ? 'той же отметки.' : 'отметки «' + exitName + '».'),

  }, {
    title: 'От входа до полного выхода',
    body: span.cmp(0) === 0 ? 'Чтобы весь поезд прошёл отметку «' + entryName + '», ему нужно переместиться на собственную длину — ' + format(length) + ' ' + unit + '.'
      : 'К расстоянию между отметками прибавляем длину поезда. В сторону выхода нужно сместиться на ' +
        format(span) + ' + ' + format(length) + ' = ' + format(span.add(length)) + ' ' + unit + '.',
  }]

  for (const interval of proof.intervals) {
    if (interval.end && interval.end.cmp(entry) <= 0) continue
    if (interval.start.cmp(exit) >= 0) break
    const from = interval.start.cmp(entry) < 0 ? entry : interval.start
    const to = interval.end && interval.end.cmp(exit) < 0 ? interval.end : exit
    const motion = interval.actors.get(passage.actorId)!
    const rate = motion.rate.exact().div(proof.period)
    const base = origin === 'entry' ? motion.position.minus(mark) : motion.position
    const right = base.exact().add(rate.mul(from.sub(interval.start)))
    function row(time: Rational, x: Rational, reason: TrainEvidence['rows'][number]['reason']) {
      rows.push({ minutes: time.toString(), values: [trainLeftEnd(x, length).toString(), x.toString()], reason })
    }
    row(from, right, from.cmp(entry) === 0 ? 'entry' : 'stage')
    const dt = to.sub(from)
    const dx = rate.mul(dt)
    if (rate.cmp(0) === 0) {
      steps.push({title:'Стоянка на участке', body:'С ' + format(from) + ' до ' + format(to) + ' мин поезд стоит. Время стоянки ' + format(dt) + ' мин входит в ответ.'})
    } else {
      const authoredRate = motion.actor.stages[motion.next - 1]?.rate
      const parameter = authoredRate && typeof authoredRate !== 'string' && 'param' in authoredRate
        ? problem.parameters.find(p => p.id === authoredRate.param) : undefined
      const perMinute = unit + '/мин'
      const speed = parameter?.value && parameter.unit && unitName(parameter.unit) !== perMinute
        ? format(parameter.value.abs()) + ' ' + unitName(parameter.unit) + ' = ' + format(rate.abs()) + ' ' + perMinute
        : format(rate.abs()) + ' ' + perMinute
      steps.push({
        title: rate.cmp(0) === direction ? (oneMark ? 'Движение мимо отметки' : 'Движение к выходу') : 'Движение обратно',
        body: 'От ' + format(from) + ' мин: путь ' + format(dx.abs()) + ' ' + unit +
          ', скорость ' + speed + '. Время на этом участке ' +
          format(dx.abs()) + ' ÷ ' + format(rate.abs()) + ' = ' + format(dt) + ' мин.',
      })
    }
    if (to.cmp(exit) === 0) row(exit, right.add(dx), 'exit')
  }
  steps.push({title:'Время прохождения', moment:exitMoment, body:'Последний конец достигает отметки «' + exitName + '» в ' + format(exit) + ' мин. Вычитаем момент входа: ' +
    format(exit) + ' − ' + format(entry) + ' = ' + format(elapsed) + ' мин = ' + format(seconds) + ' с.'})
  return {status:'solved', answer, steps, moment:exitMoment, evidence: {
    kind:'trainPassage', unit, origin, direction, entry:entry.toString(), exit:exit.toString(), elapsed:elapsed.toString(), entryMoment, exitMoment, rows,
  }}
}

export function trainPassage(problem: Problem, proof: Premises, question: Passage): Solution {
  const {scene} = problem
  const actor = scene.actors.find(item => item.id === question.actorId)
  const entry = scene.landmarks.find(item => item.id === question.entryMarkId)
  const exit = scene.landmarks.find(item => item.id === question.exitMarkId)
  if (!isMeasuredTrain(scene.environment, actor) || !entry || !exit) {
    throw new Contradiction('Для полного прохождения нужны поезд с заданной длиной и отметки на железной дороге.')
  }
  const read = reader(problem)
  const first = read(entry.at, scene.unit)
  const delta = read(exit.at, scene.unit).minus(first).exact()
  const length = read(actor.length, scene.unit).exact()
  const direction = delta.cmp(0)
  if (!direction && entry.id !== exit.id) throw new Contradiction('Для столба выберите одну и ту же отметку.')
  const attempts: Attempt[] = direction ? [{direction}] : [{direction:1}, {direction:-1}]
  const travel = delta.abs().add(length)
  for (const interval of proof.intervals) {
    const motion = interval.actors.get(actor.id)!
    const right = motion.position.minus(first).exact()
    const rate = motion.rate.exact().div(proof.period)
    for (const attempt of attempts) {
      // x is the right endpoint even in reverse. On a leftward approach the
      // leading endpoint is x−length, and its directed displacement is L−x.
      const positive = attempt.direction === 1
      const progress = positive ? right : trainLeftEnd(right, length).mul(-1)
      const result = advance(attempt, interval.start, interval.end, progress, rate.mul(attempt.direction), travel)
      if (result) return worked(problem, proof, question, first, delta.abs(), length, result)
    }
  }
  return {status:'unreachable', answer:'Полного прохождения после начала отсчёта не будет.', steps:[{
    title:'Проверяем оба конца поезда',
    body:'От начала отсчёта нет завершённого прохода от первого касания входа до выхода последнего конца. Если в начальный момент поезд уже занимает часть участка, для нового прохода ему нужно вернуться ко входу.',
  }]}
}
