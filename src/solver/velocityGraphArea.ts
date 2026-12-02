import type { Actor } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { splitUnit } from '../domain/unitRegistry'
import { unitConversion } from '../domain/units'
import { speedArea, velocitySceneUnits, velocityZeroAfter } from '../domain/velocityScene'
import { tr } from '../i18n/messages'
import { Contradiction, format, reader, type Problem, type Solution, type Step, unitName, Unproved } from './facts'
import { premises, type Premises } from './intervals'
import { modelTable, type ModelTable } from './modelTable'
import type { VelocityAreaEvidence } from './evidence'
import { divisionText } from './notation'

function stageTime(problem: Problem, actor: Actor, id: string, proof?: Premises) {
  const index = actor.stages.findIndex(stage => stage.id === id)
  const stage = actor.stages[index]
  // The graph declares both boundary times, even if independent parts of the
  // scene have no determined trajectory.
  if ((stage?.graph || actor.stages[index - 1]?.graph) && stage.start.kind === 'time')
    return reader(problem)(stage.start.minutes, 'min').exact()
  return (proof ?? premises(problem)).starts.get(id)?.time
}

/** Only the finite, authored velocity graph establishes the area. Stage
 * commands outside its bounds are used for playback and cannot extend it. */
export function velocityGraphAnswer(problem: Problem, proof?: Premises): Solution | undefined {
  const {question, scene} = problem
  if (question.kind !== 'distance' && question.kind !== 'averageSpeed') return
  const units = velocitySceneUnits(scene)
  if (!units) return

  const actor = scene.actors.find(a => a.id === question.actorId)
  if (!actor) throw new Contradiction(tr('Выбранный участник отсутствует.', 'The selected participant is missing.'))
  const time = reader(problem)
  const from = question.kind === 'distance' ? q(0) : time(question.fromMinutes, 'min').exact()
  const to = 'toStageId' in question ? stageTime(problem, actor, question.toStageId, proof)
    : time(question.kind === 'distance' ? question.minutes : question.toMinutes, 'min').exact()
  if (!to) return {status:'unreachable',
    answer:tr('Конечный этап не наступает.', 'The final stage is never reached.'),
    steps:[{title:tr('Конец промежутка', 'End of the interval'),
      body:tr('При этих условиях участник не начинает выбранный этап.', 'Under these conditions the participant never starts the selected stage.')}],
  }
  const elapsed = to.sub(from)
  if (from.cmp(0) < 0 || elapsed.cmp(0) < 0 || question.kind === 'averageSpeed' && elapsed.cmp(0) === 0)
    throw new Contradiction(tr('Проверьте границы промежутка времени.', 'Check the bounds of the time interval.'))

  const parts = splitUnit(units.speed)
  const per = parts.length === 3 && unitConversion('min', parts[2]) ? parts[2] : 'min'
  const durationScale = unitConversion('min', per)!
  // A compound unit equivalent to speed can always be expressed in length per minute.
  const speedScale = units.distancePerSpeedMinute.div(durationScale)
  const timeUnit = unitName(per), lengthUnit = unitName(units.distance)
  const speedUnit = unitName(units.speed)
  const calculationUnit = speedScale.cmp(1) === 0 ? speedUnit : lengthUnit + '/' + timeUnit
  const rows: ModelTable['rows'] = []
  const evidence: VelocityAreaEvidence = {
    kind:'velocityArea', name:actor.name, quantity:question.kind,
    speedUnit:units.speed, distanceUnit:units.distance, segments:[],
  }
  const distanceScale = units.distancePerSpeedMinute
  let cursor = from
  let negative = false

  function addArea(start: Rational, end: Rational, startSpeed: Rational, endSpeed: Rational) {
    negative ||= startSpeed.cmp(0) < 0 || endSpeed.cmp(0) < 0
    const minutes = end.sub(start)
    const duration = minutes.mul(durationScale)
    const a = startSpeed.abs().mul(speedScale), b = endSpeed.abs().mul(speedScale)
    const distance = speedArea(startSpeed, endSpeed, minutes).mul(distanceScale)
    evidence.segments.push({fromMinutes:start.toString(),toMinutes:end.toString(),fromVelocity:startSpeed.toString(),toVelocity:endSpeed.toString(),distance:distance.toString()})
    const height = a.cmp(b) === 0 ? format(a) : '(' + format(a) + ' + ' + format(b) + ') ÷ 2'
    rows.push({label:format(start) + '–' + format(end),
      values:[format(a) + ' → ' + format(b), format(duration), height + ' × ' + format(duration) + ' = ' + format(distance)],
      moment:{minutes:end.toString(),caption:tr('Конец участка', 'End of the segment')}})
  }

  for (const stage of actor.stages) {
    if (cursor.cmp(to) === 0) break
    const graph = stage.graph
    if (graph?.quantity !== 'position' || stage.start.kind !== 'time' || typeof stage.start.minutes !== 'string') continue
    const start = q(stage.start.minutes), end = q(graph.endMinutes)
    if (end.cmp(cursor) <= 0) continue
    if (start.cmp(cursor) > 0) break
    const right = end.cmp(to) < 0 ? end : to
    const slope = q(graph.to).sub(graph.from).div(end.sub(start))
    const speedAt = (t: Rational) => q(graph.from).add(slope.mul(t.sub(start)))
    const a = speedAt(cursor), b = speedAt(right)
    const zero = velocityZeroAfter(a, b, right.sub(cursor))
    if (zero) {
      const turn = cursor.add(zero)
      addArea(cursor, turn, a, q(0))
      addArea(turn, right, q(0), b)
    } else addArea(cursor, right, a, b)
    cursor = right
  }
  if (cursor.cmp(to) !== 0) throw new Unproved(tr(
    'Для расчёта пути нужен заданный график скорости на всём промежутке от {{0}} до {{1}} мин. Проверьте границы графика и вопроса.',
    'Distance requires a given velocity graph throughout the interval from {{0}} to {{1}} min. Check the graph and question bounds.',
    format(from), format(to)))

  const distances = evidence.segments.map(segment => q(segment.distance))
  const distance = distances.reduce((sum,d) => sum.add(d),q(0))
  const duration = elapsed.mul(durationScale)
  const pathAnswer = format(distance) + ' ' + lengthUnit
  const moment = {minutes:to.toString(),caption:tr('Конец промежутка', 'End of the interval')}
  if (!rows.length) return {status:'solved', answerKey:'0', answer:pathAnswer, moment, steps:[{
    title:tr('Начало движения', 'Start of the journey'),
    body:tr('В начальный момент пройденный путь равен {{0}}.', 'At the starting instant the distance travelled is {{0}}.', pathAnswer), moment,
  }]}
  rows.push({label:tr('Итого','Total'),values:['—',format(duration),format(distance)],total:true})
  const model = modelTable(tr('Путь по участкам графика','Distance by graph segment'), [
    tr('Модуль скорости, {{0}}','Speed magnitude, {{0}}',calculationUnit),
    tr('Длительность, {{0}}','Duration, {{0}}',timeUnit), tr('Путь, {{0}}','Distance, {{0}}',lengthUnit),
  ],rows,tr('Промежуток, мин','Interval, min'))
  const conversionMinutes = durationScale.cmp(1) < 0 ? q(1).div(durationScale) : q(1)
  const conversion = durationScale.cmp(1) === 0 ? '' : tr(' Для пересчёта длительности используем равенство {{0}} мин = {{1}} {{2}}.',
    ' Convert the duration using {{0}} min = {{1}} {{2}}.',format(conversionMinutes),format(conversionMinutes.mul(durationScale)),timeUnit)
  const steps: Step[] = [{
    methodKey:'velocityAreas',
    title:tr('Находим площади по графику скорости', 'Find the areas on the velocity graph'),
    body:tr('На каждом прямом участке умножаем полусумму модулей скоростей на его длительность. Получаем площадь трапеции, треугольника или прямоугольника.',
      'On each straight segment, multiply the mean of the two endpoint speed magnitudes by the duration. This gives the area of a trapezoid, triangle or rectangle.') + conversion +
      (negative ? tr(' При смене направления разделяем участок в точке нулевой скорости. Площадь под осью времени тоже прибавляем к пути.',
        'At a reversal, split the segment where the velocity is zero. Area below the time axis also contributes positively to distance.') : ''),
    model,
  }, {
    methodKey:'velocityAreaTotal',
    title:tr('Складываем пройденные расстояния','Add the distances travelled'),
    body: distances.length === 1 ? tr('За этот промежуток пройдено {{0}}.', 'The distance travelled over this interval is {{0}}.', pathAnswer) :
      tr('Путь за весь промежуток равен {{0}} = {{1}}.', 'The distance over the full interval is {{0}} = {{1}}.', distances.map(format).join(' + '),pathAnswer),
    moment,
  }]
  if (question.kind === 'distance') return {status:'solved', answerKey:distance.toString(), answer:pathAnswer, steps, moment, evidence}

  const speed = distance.div(duration).div(speedScale)
  const answer = format(speed) + ' ' + speedUnit
  const calculation = divisionText(distance,duration) + (speedScale.cmp(1) === 0 ? '' :
    ' = ' + format(distance.div(duration)) + ' ' + calculationUnit)
  steps.push({methodKey:'velocityAreaAverage',title:tr('Вычисляем среднюю скорость','Calculate the average speed'),
    body:tr('Делим весь путь {{0}} на длительность промежутка {{1}} {{2}}, включая остановки. Получаем {{3}} = {{4}}.',
      'Divide the total distance of {{0}} by the full duration of {{1}} {{2}}, including stops. This gives {{3}} = {{4}}.',
      pathAnswer,format(duration),timeUnit,calculation,answer),moment})
  return {status:'solved', answerKey:speed.toString(), answer, steps, moment, evidence}
}
