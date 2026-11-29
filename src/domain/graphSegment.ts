import { DomainError } from './errors'
import { riverCurrent, isLinearRoute, minutesPerPeriod, type Actor, type GraphSegment, type Lesson, type Observation, type Scalar, type Scene, type Stage } from './model'
import { q } from './rational'

export function graphShoreRate(graph: GraphSegment, start: string, period: Scene['period']) {
  return q(graph.to).sub(graph.from).mul(graph.direction ?? 1)
    .mul(minutesPerPeriod(period)).div(q(graph.endMinutes).sub(start))
}

/** Store the command in the ordinary stage unit. A river graph describes the
 * shore frame even if the current is a linked, still-unknown quantity. */
export function graphStageRate(scene: Scene, actor: Actor, stage: Stage): Scalar {
  if (!stage.graph || stage.start.kind !== 'time' || typeof stage.start.minutes !== 'string')
    throw new DomainError('graph', stage.id + '.start')
  const shore = graphShoreRate(stage.graph, stage.start.minutes, scene.period)
  const current = riverCurrent(scene, actor)
  if (scene.environment !== 'river') return shore.toString()
  return typeof current === 'string' ? shore.sub(current).toString()
    : {op:'sub', left:shore.toString(), right:current}
}

function sameScalar(a: Scalar, b: Scalar): boolean {
  if (typeof a === 'string' || typeof b === 'string')
    return typeof a === 'string' && typeof b === 'string' && q(a).cmp(b) === 0
  if ('param' in a || 'param' in b) return 'param' in a && 'param' in b && a.param === b.param
  return a.op === b.op && sameScalar(a.left, b.left) && sameScalar(a.right, b.right)
}

export function validateGraphSegment(scene: Scene, actor: Actor, stage: Stage, next?: Stage) {
  const graph = stage.graph
  if (graph === undefined) return
  const fail = () => { throw new DomainError('graph', stage.id + '.graph') }
  if (!graph || typeof graph !== 'object' || !isLinearRoute(scene.environment) || stage.docked ||
      (graph.quantity !== 'position' && graph.quantity !== 'distance') ||
      stage.start.kind !== 'time' || typeof stage.start.minutes !== 'string') return fail()
  for (const value of [graph.from, graph.to, graph.endMinutes]) {
    if (typeof value !== 'string') return fail()
    try { q(value) } catch { return fail() }
  }
  const delta = q(graph.to).cmp(graph.from)
  if (q(stage.start.minutes).cmp(graph.endMinutes) >= 0 ||
      (graph.quantity === 'distance' && (q(graph.from).cmp(0) < 0 || delta < 0))) return fail()
  if (graph.quantity === 'distance' && delta > 0) {
    if (graph.direction !== 1 && graph.direction !== -1) return fail()
  } else if (graph.direction !== undefined) return fail()
  // The next ordinary or graphical command owns the motion after the closed
  // interval. Its explicit boundary prevents extrapolation of a finite graph.
  if (next?.start.kind !== 'time' || typeof next.start.minutes !== 'string' ||
      q(next.start.minutes).cmp(graph.endMinutes) !== 0 || !sameScalar(stage.rate, graphStageRate(scene, actor, stage))) return fail()
}

export function projectGraphMotion(lesson: Lesson): Lesson {
  if (!lesson.scene.actors.some(actor => actor.stages.some(stage => stage.graph))) return lesson
  const scene = lesson.scene
  return {...lesson, scene:{...scene, actors:scene.actors.map(actor => ({...actor, stages:actor.stages.map(stage =>
    stage.graph ? {...stage, rate:graphStageRate(scene, actor, stage)} : stage)}))}}
}

/** These constraints are a projection of the declared graph, never separate
 * observations in the saved document. Interior joins already share a value. */
export function graphAnchorReadings(scene: Scene): Observation[] {
  return scene.actors.flatMap(actor => actor.stages.flatMap((stage,index) => {
    const g = stage.graph
    if (!g || actor.stages[index - 1]?.graph?.quantity === g.quantity ||
        stage.start.kind !== 'time' || typeof stage.start.minutes !== 'string') return []
    return [{id:stage.id, minutes:stage.start.minutes, value:g.from, quantity:{kind:g.quantity, actorId:actor.id}}]
  }))
}
