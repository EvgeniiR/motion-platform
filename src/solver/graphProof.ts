import { graphShoreRate } from '../domain/graphSegment'
import type { Actor, GraphSegment, Question, Stage } from '../domain/model'
import { q } from '../domain/rational'
import { sceneUnits } from '../domain/units'
import { Contradiction, format, reader, type Problem, type Solution, type Step, unitName } from './facts'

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

/** The interval solver still owns motion, crossings and path. Explain where
 * its signed coefficients came from when the teacher supplied graph vertices. */
export function explainGraphRates(problem: Problem, result: Solution): Solution {
  if (result.status !== 'solved') return result
  const question = problem.question
  if (question.kind === 'graphSpeed' || question.kind === 'parameter') return result
  const ids = 'actorId' in question ? [question.actorId] : 'firstId' in question ? [question.firstId,question.secondId] : []
  const limit = 'minutes' in question ? reader(problem)(question.minutes, sceneUnits(problem.scene).time).exact()
    : result.moment ? q(result.moment.minutes) : undefined
  const steps: Step[] = []
  for (const actor of problem.scene.actors.filter(a => ids.includes(a.id))) {
    const relevant = actor.stages.filter((s): s is Stage & {graph:GraphSegment; start:{kind:'time'; minutes:string}} =>
      !!s.graph && s.start.kind === 'time' && typeof s.start.minutes === 'string' && (!limit || q(s.start.minutes).cmp(limit) < 0))
    if (limit && (question.kind === 'position' || question.kind === 'distance')) {
      const local = relevant.find(s => s.graph.quantity === question.kind && q(s.graph.endMinutes).cmp(limit) >= 0)
      if (local) {
        const {graph,start} = local
        const fraction = limit.sub(start.minutes).div(q(graph.endMinutes).sub(start.minutes))
        const from = format(q(graph.from))
        const delta = format(q(graph.to).sub(graph.from))
        const unit = unitName(problem.scene.unit)
        const moment = {minutes:limit.toString(), caption:question.kind === 'distance' ? 'Пройденный путь' : 'Координата'}
        return {...result, moment, steps:[{title:'Читаем отрезок графика', moment, body:'К моменту ' + format(limit) +
          ' мин прошло ' + format(fraction) + ' длительности участка. Изменение на всём участке равно ' + delta +
          ' ' + unit + '. Получаем ' + from + ' + (' + delta + ') × ' + format(fraction) + ' = ' + result.answer + '.'}]}
      }
    }
    for (const stage of relevant) steps.push(slopeStep(problem, actor, stage.graph, stage.start.minutes))
  }
  return steps.length ? {...result, steps:[...steps, ...result.steps]} : result
}
