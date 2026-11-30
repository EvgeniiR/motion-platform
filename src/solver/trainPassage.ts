import { tr } from '../i18n/messages'
import { isMeasuredTrain, trainLeftEnd } from '../domain/train'
import type { Question } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { Contradiction, format, reader, unitName, type Linear, type Problem, type Solution, type Step } from './facts'
import type { Premises } from './intervals'
import type { TrainEvidence } from './evidence'
import { sceneUnits } from '../domain/units'
import { trainMeasurement, trainTimingSteps } from './trainTimingSteps'
import { sceneCoordinateOrigin } from './coordinateLandmarks'
import { modelTable, type ModelTable } from './modelTable'
import { divisionText } from './notation'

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
  const perSecondUnit = problem.scene.unit + '/s'
  const answer = tr('{{0}} с ({{1}} мин)', '{{0}} s ({{1}} min)', format(seconds), format(elapsed))
  const entryName = problem.scene.landmarks.find(m => m.id === passage.entryMarkId)!.label
  const exitName = problem.scene.landmarks.find(m => m.id === passage.exitMarkId)!.label
  const oneMark = passage.entryMarkId === passage.exitMarkId
  const entryMoment = {minutes:entry.toString(), markId:passage.entryMarkId, caption:tr('Поезд достиг отметки «{{0}}»', 'The train reaches landmark {{0}}', entryName)}
  const exitMoment = {minutes:exit.toString(), markId:passage.exitMarkId, caption:tr('Поезд освободил отметку «{{0}}»', 'The train clears landmark {{0}}', exitName)}
  const origin = mark.terms.size ? 'entry' : 'scene'
  const coordinateOrigin = origin === 'entry' ? entryName : sceneCoordinateOrigin(problem)
  const entryLevel = origin === 'entry' ? q(0) : mark.exact()
  const segments: TrainEvidence['segments'] = []
  const rows: TrainEvidence['rows'] = []
  const phases: ModelTable['rows'] = []
  const phaseSteps: Step[] = []
  const steps: Step[] = [{
    title: tr('Начало отсчёта времени прохождения', 'When to start timing'), moment:entryMoment,
    body: tr('{{0}} достигает отметки «{{1}}» при t = {{2}} с. Отсчёт закончится, когда хвост поезда достигнет {{3}}',
      '{{0}} reaches “{{1}}” at {{2}} s. The train has fully passed when its other end reaches {{3}}',
      (direction === 1 ? tr('Поезд идёт вправо. Правый конец', 'The train moves to the right. Its right end') : tr('Поезд идёт влево. Левый конец', 'The train moves to the left. Its left end')), entryName, format(entry.mul(60)), (oneMark ? tr('той же отметки.', 'the same landmark.') : tr('отметки «{{0}}».', '“{{0}}”.', exitName))),

  }, {
    title: tr('От входа до полного выхода', 'From entry to complete exit'),
    body: span.cmp(0) === 0 ? tr('Чтобы весь поезд прошёл отметку «{{0}}», ему нужно переместиться на собственную длину — {{1}} {{2}}.',
      'To pass landmark {{0}} completely, the train must travel its own length, {{1}} {{2}}.',
      entryName, format(length), unit)
      : tr('К расстоянию между отметками прибавляем длину поезда. В сторону выхода нужно сместиться на {{0}} + {{1}} = {{2}} {{3}}.',
        'Add the length of the train to the distance between the landmarks. The required displacement towards the exit is {{0}} + {{1}} = {{2}} {{3}}.',
        format(span), format(length), format(span.add(length)), unit),
  }]

  for (const interval of proof.intervals) {
    if (interval.start.cmp(exit) >= 0) break
    const motion = interval.actors.get(passage.actorId)!
    const rate = motion.rate.exact().div(proof.period)
    const base = origin === 'entry' ? motion.position.minus(mark) : motion.position
    const position = base.exact()
    const stage = motion.actor.stages[motion.next-1]
    const velocity = rate.div(60)
    const speedReading = trainMeasurement(problem,stage?.rate,sceneUnits(problem.scene).rate,velocity.abs(),perSecondUnit)
    if (segments.at(-1)?.perMinute !== rate.toString()) {
      segments.push({minutes:interval.start.toString(), right:position.toString(), perMinute:rate.toString(), speedReading})
    }
    if (interval.end && interval.end.cmp(entry) <= 0) continue
    const from = interval.start.cmp(entry) < 0 ? entry : interval.start
    const to = interval.end && interval.end.cmp(exit) < 0 ? interval.end : exit
    const right = position.add(rate.mul(from.sub(interval.start)))
    function row(time: Rational, x: Rational, reason: TrainEvidence['rows'][number]['reason']) {
      rows.push({ minutes: time.toString(), values: [trainLeftEnd(x, length).toString(), x.toString()], reason })
    }
    row(from, right, from.cmp(entry) === 0 ? 'entry' : 'stage')
    const dt = to.sub(from).mul(60)
    const dx = velocity.mul(dt)
    const startSeconds = format(from.mul(60)), endSeconds = format(to.mul(60))
    const title = rate.cmp(0) === 0
      ? tr('Стоянка на участке', 'Stop during the passage')
      : rate.cmp(0) !== direction
        ? tr('Движение обратно', 'Moving back')
        : oneMark ? tr('Движение мимо отметки', 'Passing the landmark') : tr('Движение к выходу', 'Moving towards the exit')
    phases.push({
      label: tr('{{0}}–{{1}} с · {{2}}', '{{0}}–{{1}} s · {{2}}', startSeconds, endSeconds, title),
      values:[format(velocity.mul(direction)), format(dx.mul(direction)), format(dt)],
      moment:from.cmp(entry) === 0 ? entryMoment : {minutes:from.toString(), caption:title},
    })
    if (rate.cmp(0) === 0) {
      phaseSteps.push({title, body:tr('С {{0}} до {{1}} с поезд стоит. Время стоянки {{2}} с входит в ответ.',
        'The train is stationary from {{0}} to {{1}} s. Include the {{2}} s stop in the total time.',
        startSeconds, endSeconds, format(dt))})
    } else {
      phaseSteps.push({
        title,
        body: tr('С момента t = {{0}} с поезд проходит {{1}} {{2}} со скоростью {{3}}. Время на этом участке {{4}} = {{5}} с.',
          'From {{0}} s, the train covers {{1}} {{2}} at {{3}}. This leg takes {{4}} = {{5}} s.',
          startSeconds, format(dx.abs()), unit, speedReading, divisionText(dx.abs(),velocity.abs()), format(dt)),
      })
    }
    if (to.cmp(exit) === 0) row(exit, right.add(dx), 'exit')
  }
  if (phases.length > 1) {
    const model = modelTable(tr('Этапы полного проезда', 'Phases of the full passage'), [
      tr('Скорость со знаком, {{0}}', 'Signed velocity, {{0}}', unitName(perSecondUnit)),
      tr('Смещение, {{0}}', 'Displacement, {{0}}', unit),
      tr('Длительность, {{0}}', 'Duration, {{0}}', unitName('s')),
    ], [...phases, {label:tr('Итого', 'Total'), values:['—', format(span.add(length)), format(seconds)], total:true}], tr('Этап', 'Phase'))
    steps.push({
      title:tr('Разбиваем проезд на этапы', 'Split the passage into phases'),
      model,
      body:tr('Считаем направление проезда положительным. Для каждого этапа умножаем скорость со знаком на длительность и получаем смещение. В общее время входят все этапы проезда, включая стоянки.',
        'Take the direction of passage as positive. Multiply the signed velocity by the phase duration to get its displacement. Include all phases of the passage in the total time, including stops.'),
    })
  } else steps.push(...phaseSteps)
  steps.push({title:tr('Время прохождения', 'Passage time'), moment:exitMoment, body:tr('Хвост поезда достигает отметки «{{0}}» при t = {{1}} с. Время прохождения равно {{1}} − {{2}} = {{3}} с.',
    'The rear of the train reaches “{{0}}” at {{1}} s. Subtract the entry time to get {{1}} − {{2}} = {{3}} s.',
    exitName, format(exit.mul(60)), format(entry.mul(60)), format(seconds))})
  return {status:'solved', answerKey:elapsed.toString(), answer, steps, moment:exitMoment, evidence: {
    kind:'trainPassage', unit, origin, coordinateOrigin, direction, length:length.toString(), entryName, exitName, segments,
    entryLevel:entryLevel.toString(), exitLevel:entryLevel.add(span.mul(direction)).toString(), entry:entry.toString(), exit:exit.toString(), elapsed:elapsed.toString(), entryMoment, exitMoment, rows,
  }}
}

export function trainPassage(problem: Problem, proof: Premises, question: Passage): Solution {
  const {scene} = problem
  const actor = scene.actors.find(item => item.id === question.actorId)
  const entry = scene.landmarks.find(item => item.id === question.entryMarkId)
  const exit = scene.landmarks.find(item => item.id === question.exitMarkId)
  if (!isMeasuredTrain(scene.environment, actor) || !entry || !exit) {
    throw new Contradiction(tr('Для полного прохождения нужны поезд с заданной длиной и отметки на железной дороге.',
      'A complete passage requires a train of known length and landmarks on the railway.'))
  }
  const read = reader(problem)
  const first = read(entry.at, scene.unit)
  const delta = read(exit.at, scene.unit).minus(first).exact()
  const length = read(actor.length, scene.unit).exact()
  const direction = delta.cmp(0)
  if (!direction && entry.id !== exit.id) throw new Contradiction(tr('Для столба выберите одну и ту же отметку.',
    'To model a single post, select the same landmark for entry and exit.'))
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
      if (result) {
        const solution = worked(problem, proof, question, first, delta.abs(), length, result)
        if (solution.evidence?.kind !== 'trainPassage') return solution
        const steps = trainTimingSteps(problem,proof,actor,delta.abs(),length,solution.evidence)
        return steps ? {...solution,steps} : solution
      }
    }
  }
  return {status:'unreachable', answer:tr('Полного прохождения после начала отсчёта не будет.', 'No complete passage occurs after the start.'), steps:[{
    title:tr('Проверяем оба конца поезда', 'Check both ends of the train'),
    body:tr('От начала отсчёта нет завершённого прохода от первого касания входа до выхода последнего конца. Если в начальный момент поезд уже занимает часть участка, для нового прохода ему нужно вернуться ко входу.',
      'There is no complete passage from the leading end reaching the entry to the trailing end clearing the exit. If the train starts partly inside the section, it must return to the entry before making a new passage.'),
  }]}
}
