import { graphShoreRate } from '../domain/graphSegment'
import type { Actor, GraphSegment, Question, Stage } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { sceneUnits } from '../domain/units'
import { Contradiction, format, reader, type Problem, type Solution, type Step, unitName, Unproved } from './facts'

function slopeStep(problem: Problem, actor: Actor, graph: GraphSegment, start: string): Step {
  const {scene} = problem
  const rate = graphShoreRate(graph, start, scene.period)
  const slope = graph.quantity === 'distance' ? rate.abs() : rate
  const frame = scene.environment === 'river' || scene.environment === 'lake' ? ' относительно берега' : ''
  const direction = rate.cmp(0) === 0 ? 'Участник стоит' + frame + '.' :
    (graph.quantity === 'distance' ? 'По заданному направлению координата ' : 'Координата ') +
    (rate.cmp(0) > 0 ? 'возрастает.' : 'убывает.')
  const fmt = (value: string) => format(q(value))
  const operand = (value: string) => q(value).cmp(0) < 0 ? '(' + fmt(value) + ')' : fmt(value)
  const formula = '(' + fmt(graph.to) + ' − ' + operand(graph.from) + ') / (' + fmt(graph.endMinutes) + ' − ' +
    operand(start) + ')' + (scene.period === 'hour' ? ' × 60' : '')
  return {title:'Наклон графика · ' + actor.name + ' · ' + fmt(start) + '–' + fmt(graph.endMinutes) + ' мин',
    body:(graph.quantity === 'distance' ? 'Изменение пути' : 'Изменение координаты') + ' делим на время. ' +
      formula + ' = ' + format(slope) + ' ' + unitName(sceneUnits(scene).rate) + '. ' + direction,
    moment:{minutes:q(start).add(graph.endMinutes).div(2).toString(), caption:'Движение на выбранном участке'}}
}

export function graphSpeedAnswer(problem: Problem, question: Extract<Question, {kind:'graphSpeed'}>): Solution {
  const actor = problem.scene.actors.find(a => a.id === question.actorId)
  const stage = actor?.stages.find(s => s.id === question.stageId)
  if (!actor || !stage?.graph || stage.start.kind !== 'time' || typeof stage.start.minutes !== 'string')
    throw new Contradiction('Для вопроса о скорости нужен участок заданной ломаной.')
  const step = slopeStep(problem, actor, stage.graph, stage.start.minutes)
  const speed = graphShoreRate(stage.graph, stage.start.minutes, problem.scene.period).abs()
  const answer = format(speed) + ' ' + unitName(sceneUnits(problem.scene).rate)
  if (stage.graph.quantity === 'position') step.body += ' Модуль скорости равен ' + answer + '.'
  return {status:'solved', answer, steps:[step], moment:step.moment}
}

type GraphStage = Stage & {graph:GraphSegment; start:{kind:'time'; minutes:string}}

function isGraphStage(stage: Stage): stage is GraphStage {
  return !!stage.graph && stage.start.kind === 'time' && typeof stage.start.minutes === 'string'
}

/** A local reading depends on the two declared endpoints. Their admissibility
 * and that of the rest of the lesson are checked by the regular solver. */
export function localGraphAnswer(problem: Problem): Solution | undefined {
  const question = problem.question
  if (question.kind === 'graphSpeed') return graphSpeedAnswer(problem, question)
  if (question.kind !== 'position' && question.kind !== 'distance') return
  const actor = problem.scene.actors.find(a => a.id === question.actorId)
  if (!actor?.stages.some(isGraphStage)) return
  let time: Rational
  try { time = reader(problem)(question.minutes, sceneUnits(problem.scene).time).exact() }
  catch (error) { if (error instanceof Unproved) return; throw error }
  if (time.cmp(0) < 0) return
  const unit = unitName(problem.scene.unit)
  const moment = {minutes:time.toString(), caption:question.kind === 'distance' ? 'Пройденный путь' : 'Координата'}
  const stages = actor.stages.filter(isGraphStage)
  const local = stages.find(s => s.graph.quantity === question.kind && q(s.start.minutes).cmp(time) <= 0 && q(s.graph.endMinutes).cmp(time) >= 0)
  if (local) {
    const {graph,start} = local
    const fraction = time.sub(start.minutes).div(q(graph.endMinutes).sub(start.minutes))
    const delta = q(graph.to).sub(graph.from)
    const answer = format(q(graph.from).add(delta.mul(fraction))) + ' ' + unit
    const body = fraction.cmp(0) === 0 || fraction.cmp(1) === 0
      ? 'При t = ' + format(time) + ' мин ордината вершины равна ' + answer + '.'
      : 'К моменту ' + format(time) + ' мин прошло ' + format(time.sub(start.minutes)) + ' из ' +
        format(q(graph.endMinutes).sub(start.minutes)) + ' мин участка. Изменение на всём участке равно ' +
        format(delta) + ' ' + unit + '. Получаем ' + format(q(graph.from)) + ' + (' + format(delta) + ') × ' +
        format(fraction) + ' = ' + answer + '.'
    return {status:'solved', answer, moment, steps:[{title:'Читаем отрезок графика', moment, body}]}
  }
  if (question.kind !== 'distance' || time.cmp(0) === 0) return
  // Along a coordinate polyline cumulative path is the sum of the magnitudes
  // of the displacements. This proof requires coverage from t = 0.
  let now = q(0)
  let path = q(0)
  const terms: string[] = []
  for (const stage of actor.stages) {
    if (!isGraphStage(stage) || stage.graph.quantity !== 'position' || now.cmp(stage.start.minutes) !== 0) return
    const {from,to,endMinutes} = stage.graph
    const end = q(endMinutes)
    const through = time.cmp(end) < 0 ? time : end
    const fraction = through.sub(now).div(end.sub(now))
    const delta = q(to).sub(from)
    path = path.add(delta.abs().mul(fraction))
    terms.push('|' + format(q(to)) + ' − (' + format(q(from)) + ')|' + (fraction.cmp(1) === 0 ? '' : ' × ' + format(fraction)))
    if (through.cmp(time) === 0) {
      const answer = format(path) + ' ' + unit
      const partial = fraction.cmp(1) === 0 ? '' : ' На последнем участке прошло ' + format(through.sub(now)) + ' из ' +
        format(end.sub(now)) + ' мин, поэтому берём ' + format(fraction) + ' его длины.'
      return {status:'solved', answer, moment, steps:[{title:'Складываем путь по участкам', moment,
        body:'На каждом отрезке берём модуль изменения координаты.' + partial + ' S = ' + terms.join(' + ') + ' = ' + answer + '.'}]}
    }
    now = end
  }
}

/** The interval solver still owns motion, crossings and path. Explain where
 * its signed coefficients came from when the teacher supplied graph vertices. */
export function explainGraphRates(problem: Problem, result: Solution): Solution {
  if (result.status !== 'solved') return result
  const question = problem.question
  if (question.kind === 'graphSpeed' || question.kind === 'parameter') return result
  const direct = localGraphAnswer(problem)
  if (direct && direct.answer === result.answer) return {...result, ...direct}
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
