import { tr } from '../i18n/messages'
import { divisionText } from './notation'
import { graphShoreRate } from '../domain/graphSegment'
import { velocitySceneUnits } from '../domain/velocityScene'
import { minutesPerPeriod, type Actor, type GraphSegment, type Question, type Stage } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { sceneUnits } from '../domain/units'
import { Contradiction, format, reader, type Problem, type Solution, type Step, unitName, Unproved } from './facts'
import { modelTable, type ModelTable } from './modelTable'

type SolvedSolution = Extract<Solution, {status:'solved'}>

function slopeStep(problem: Problem, actor: Actor, graph: GraphSegment, start: string): Step {
  const {scene} = problem
  const rate = graphShoreRate(graph, start, scene.period)
  const slope = graph.quantity === 'distance' ? rate.abs() : rate
  const frame = scene.environment === 'river' || scene.environment === 'lake' ? tr(' относительно берега', ' relative to the shore') : ''
  const direction = rate.cmp(0) === 0 ? tr('Участник стоит{{0}}.', 'The participant is stationary{{0}}.', frame) :
    (graph.quantity === 'distance' ? tr('По заданному направлению координата ', 'In the given direction of travel, the position ') : tr('Координата ', 'The position ')) +
    (rate.cmp(0) > 0 ? tr('возрастает.', 'increases.') : tr('убывает.', 'decreases.'))
  const fmt = (value: string) => format(q(value))
  const operand = (value: string) => q(value).cmp(0) < 0 ? '(' + fmt(value) + ')' : fmt(value)
  const formula = '(' + fmt(graph.to) + ' − ' + operand(graph.from) + ') / (' + fmt(graph.endMinutes) + ' − ' +
    operand(start) + ')' + (scene.period === 'hour' ? ' × 60' : '')
  return {title:tr('Наклон графика · {{0}} · {{1}}–{{2}} мин',
    'Graph slope · {{0}} · {{1}}–{{2}} min',
    actor.name, fmt(start), fmt(graph.endMinutes)),
    body:tr('{{0}} делим на время. {{1}} = {{2}} {{3}}. {{4}}',
      'Divide {{0}} by the elapsed time. {{1}} = {{2}} {{3}}. {{4}}',
      (graph.quantity === 'distance' ? tr('Изменение пути', 'the change in distance travelled') : tr('Изменение координаты', 'the change in position')), formula, format(slope), unitName(sceneUnits(scene).rate), direction),
    moment:{minutes:q(start).add(graph.endMinutes).div(2).toString(), caption:tr('Движение на выбранном участке', 'Motion on the selected leg')}}
}

export function graphSpeedAnswer(problem: Problem, question: Extract<Question, {kind:'graphSpeed'}>): SolvedSolution {
  const actor = problem.scene.actors.find(a => a.id === question.actorId)
  const stage = actor?.stages.find(s => s.id === question.stageId)
  if (!actor || !stage?.graph || stage.start.kind !== 'time' || typeof stage.start.minutes !== 'string')
    throw new Contradiction(tr('Для вопроса о скорости нужен участок заданной ломаной.',
      'A graph-speed question requires a segment of the given polyline.'))
  const step = slopeStep(problem, actor, stage.graph, stage.start.minutes)
  const speed = graphShoreRate(stage.graph, stage.start.minutes, problem.scene.period).abs()
  const answer = format(speed) + ' ' + unitName(sceneUnits(problem.scene).rate)
  const graph = stage.graph, start = q(stage.start.minutes), end = q(graph.endMinutes)
  const from = q(graph.from), to = q(graph.to), distance = to.sub(from).abs()
  const elapsed = end.sub(start), hours = problem.scene.period === 'hour', duration = elapsed.div(hours ? 60 : 1)
  const unit = unitName(problem.scene.unit)
  const operand = (n:Rational) => n.cmp(0) < 0 ? '('+format(n)+')' : format(n)
  const difference = (to.cmp(from) >= 0 ? operand(to)+' − '+operand(from) : operand(from)+' − '+operand(to))
  const direction = to.cmp(from) < 0 ? tr('убывает','decreases') : to.cmp(from) > 0 ? tr('возрастает','increases') : tr('не меняется','stays constant')
  const reading = graph.quantity === 'position'
    ? tr('На этом участке координата {{5}} (от {{0}} до {{1}} {{2}}). Пройденный путь равен {{3}} = {{4}} {{2}}.',
      'On this segment the position {{5}} (from {{0}} to {{1}} {{2}}). The distance travelled is {{3}} = {{4}} {{2}}.',format(from),format(to),unit,difference,format(distance),direction)
    : tr('График пути показывает {{0}} и {{1}} {{2}} в начале и конце участка. На этом участке пройдено {{3}} = {{4}} {{2}}.',
      'The distance graph reads {{0}} and {{1}} {{2}} at the start and end of the segment. The distance travelled on this leg is {{3}} = {{4}} {{2}}.',format(from),format(to),unit,difference,format(distance))
  const time = tr(' Время движения {{0}} − {{1}} = {{2}} мин', ' The elapsed time is {{0}} − {{1}} = {{2}} min',format(end),format(start),format(elapsed))+
    (hours ? tr(' = {{0}} ч.', ' = {{0}} h.',format(duration)) : '.')
  step.body = reading+time+tr(' Делим путь на время: {{0}} = {{1}}.', ' Divide distance by time: {{0}} = {{1}}.',divisionText(distance,duration),answer)
  const point = (minutes: string, value: string) => ({minutes:q(minutes).toString(), value:q(value).toString()})
  return {status:'solved', answerKey:speed.toString(), answer, steps:[step], moment:step.moment,
    evidence:{kind:'graphSpeed', name:actor.name, quantity:stage.graph.quantity, unit:unitName(problem.scene.unit),
      from:point(stage.start.minutes, stage.graph.from), to:point(stage.graph.endMinutes, stage.graph.to),
      speed:speed.toString(), rateUnit:unitName(sceneUnits(problem.scene).rate), period:minutesPerPeriod(problem.scene.period)}}
}

type GraphStage = Stage & {graph:GraphSegment; start:{kind:'time'; minutes:string}}

function isGraphStage(stage: Stage): stage is GraphStage {
  return !!stage.graph && stage.start.kind === 'time' && typeof stage.start.minutes === 'string'
}

/** A local reading depends on the two declared endpoints. Their admissibility
 * and that of the rest of the lesson are checked by the regular solver. */
export function localGraphAnswer(problem: Problem): SolvedSolution | undefined {
  const question = problem.question
  if (question.kind === 'graphSpeed') return graphSpeedAnswer(problem, question)
  if (question.kind !== 'position' && question.kind !== 'distance') return
  if (velocitySceneUnits(problem.scene)) return
  const actor = problem.scene.actors.find(a => a.id === question.actorId)
  if (!actor?.stages.some(isGraphStage)) return
  let time: Rational
  try { time = reader(problem)(question.minutes, sceneUnits(problem.scene).time).exact() }
  catch (error) { if (error instanceof Unproved) return; throw error }
  if (time.cmp(0) < 0) return
  const unit = unitName(problem.scene.unit)
  const moment = {minutes:time.toString(), caption:question.kind === 'distance' ? tr('Пройденный путь', 'Distance travelled') : tr('Координата', 'Position')}
  const stages = actor.stages.filter(isGraphStage)
  const local = stages.find(s => s.graph.quantity === question.kind && q(s.start.minutes).cmp(time) <= 0 && q(s.graph.endMinutes).cmp(time) >= 0)
  if (local) {
    const {graph,start} = local
    const fraction = time.sub(start.minutes).div(q(graph.endMinutes).sub(start.minutes))
    const delta = q(graph.to).sub(graph.from)
    const reading = q(graph.from).add(delta.mul(fraction))
    const answer = format(reading) + ' ' + unit
    const body = fraction.cmp(0) === 0 || fraction.cmp(1) === 0
      ? tr('При t = {{0}} мин ордината вершины равна {{1}}.',
        'At t = {{0}} min, the vertical coordinate of the vertex is {{1}}.',
        format(time), answer)
      : tr('К моменту {{0}} мин прошло {{1}} из {{2}} мин участка. Изменение на всём участке равно {{3}} {{4}}. Получаем {{5}} + ({{3}}) × {{6}} = {{7}}.',
        'At {{0}} min, {{1}} of the segment’s {{2}} min have elapsed. The total change on the segment is {{3}} {{4}}. The reading is {{5}} + ({{3}}) × {{6}} = {{7}}.',
        format(time), format(time.sub(start.minutes)), format(q(graph.endMinutes).sub(start.minutes)), format(delta), unit, format(q(graph.from)), format(fraction), answer)
    return {status:'solved', answerKey:reading.toString(), answer, moment, steps:[{title:tr('Читаем отрезок графика', 'Read the line segment'), moment, body}]}
  }
  if (question.kind !== 'distance' || time.cmp(0) === 0) return
  // Along a coordinate polyline cumulative path is the sum of the magnitudes
  // of the displacements. This proof requires coverage from t = 0.
  let now = q(0)
  let path = q(0)
  const terms: string[] = []
  const modelRows: ModelTable['rows'] = []
  for (const stage of actor.stages) {
    if (!isGraphStage(stage) || stage.graph.quantity !== 'position' || now.cmp(stage.start.minutes) !== 0) return
    const {from,to,endMinutes} = stage.graph
    const end = q(endMinutes)
    const through = time.cmp(end) < 0 ? time : end
    const fraction = through.sub(now).div(end.sub(now))
    const delta = q(to).sub(from)
    const distance = delta.abs().mul(fraction)
    path = path.add(distance)
    const term = '|' + format(q(to)) + ' − (' + format(q(from)) + ')|' + (fraction.cmp(1) === 0 ? '' : ' × ' + format(fraction))
    terms.push(term)
    modelRows.push({label:format(now) + '–' + format(through),
      values:[format(delta.mul(fraction)).replace(/^-/, '−'), term + ' = ' + format(distance)]})
    if (through.cmp(time) === 0) {
      const answer = format(path) + ' ' + unit
      const partial = fraction.cmp(1) === 0 ? '' : tr(' На последнем участке прошло {{0}} из {{1}} мин, поэтому берём {{2}} его длины.',
        ' On the last segment, {{0}} of {{1}} min have elapsed, so include {{2}} of its length.',
        format(through.sub(now)), format(end.sub(now)), format(fraction))
      const model = modelTable(tr('Из координат в пройденный путь', 'From coordinates to distance travelled'), [
        tr('Изменение координаты, {{0}}', 'Change in position, {{0}}', unit),
        tr('Путь, {{0}}', 'Distance, {{0}}', unit),
      ], modelRows, tr('Отрезок времени, мин', 'Time interval, min'))
      return {status:'solved', answerKey:path.toString(), answer, moment, steps:[{title:tr('Складываем путь по участкам', 'Add the distances on the segments'), moment, model,
        body:tr('На каждом отрезке берём модуль изменения координаты.{{0}} S = {{1}} = {{2}}.',
          'On each segment, take the absolute value of the change in position.{{0}} S = {{1}} = {{2}}.',
          partial, terms.join(' + '), answer)}]}
    }
    now = end
  }
}

/** The interval solver still owns motion, crossings and path. Explain where
 * its signed coefficients came from when the teacher supplied graph vertices. */
export function explainGraphRates(problem: Problem, result: Solution): Solution {
  if (result.status !== 'solved') return result
  const question = problem.question
  if (question.kind === 'graphSpeed' || question.kind === 'parameter' || question.kind === 'speedProfile') return result
  const direct = localGraphAnswer(problem)
  if (direct && direct.answerKey === result.answerKey) return {...result, ...direct}
  const ids = 'actorId' in question ? [question.actorId] : 'firstId' in question ? [question.firstId,question.secondId] : []
  const limit = 'minutes' in question ? reader(problem)(question.minutes, sceneUnits(problem.scene).time).exact()
    : result.moment ? q(result.moment.minutes) : undefined
  const steps: Step[] = []
  for (const actor of problem.scene.actors.filter(a => ids.includes(a.id))) {
    const relevant = actor.stages.filter(isGraphStage).filter(s => !limit || q(s.start.minutes).cmp(limit) < 0)
    for (const stage of relevant) steps.push(slopeStep(problem, actor, stage.graph, stage.start.minutes))
  }
  return steps.length ? {...result, steps:[...steps, ...result.steps]} : result
}
