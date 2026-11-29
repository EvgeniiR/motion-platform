import { observedStageIds } from '../domain/eventFacts'
import { parameterIds, type Lesson, type Scalar } from '../domain/model'
import type { Rational } from '../domain/rational'
import type { SceneEvent, Simulation } from '../domain/simulation'
import { resolveQuantity } from '../domain/units'

export function statedQuantity(lesson: Lesson, value: Scalar, unit: string) {
  if (parameterIds(value).every(id => lesson.parameters.some(p => p.id === id && p.given))) {
    return resolveQuantity(value, lesson.parameters, unit)
  }
}

// A given interval fixes an endpoint on the lesson clock only when the other
// endpoint already has an absolute time. Neither speeds nor trial inputs enter here.
export function statedStageEvents(lesson: Lesson, simulation: Simulation, hasTrajectory = true): SceneEvent[] {
  const times = new Map<string, Rational>()
  const neighbors = new Map<string, {id: string; delta: Rational}[]>()
  function link(from: string, to: string, duration: Scalar) {
    const delta = statedQuantity(lesson,duration,'min')
    if (!delta) return
    for (const [a,b,d] of [[from,to,delta],[to,from,delta.mul(-1)]] as const) {
      const edges = neighbors.get(a) ?? []
      edges.push({id:b,delta:d})
      neighbors.set(a,edges)
    }
  }
  for (const actor of lesson.scene.actors) {
    for (const [index,stage] of actor.stages.entries()) {
      const start = stage.start
      if (start.kind === 'time') {
        const at = statedQuantity(lesson,start.minutes,'min')
        if (at) times.set(stage.id,at)
      }
      if (start.kind === 'afterPrevious' && index > 0) link(actor.stages[index-1].id,stage.id,start.minutes)
    }
  }
  for (const fact of lesson.eventFacts ?? []) {
    if (fact.kind === 'elapsed') link(fact.fromStageId,fact.toStageId,fact.minutes)
  }
  const queue = [...times.keys()]
  for (let i = 0; i < queue.length; i++) {
    const from = queue[i]
    for (const edge of neighbors.get(from) ?? []) {
      if (times.has(edge.id)) continue
      times.set(edge.id,times.get(from)!.add(edge.delta))
      queue.push(edge.id)
    }
  }
  if (hasTrajectory) {
    return simulation.events.filter(event => times.get(event.stageId)?.cmp(event.time) === 0)
  }
  // With no unique trajectory the facts themselves attest that their named
  // stages occurred. A scheduled later command alone need never be reached.
  const witnessed = new Set(lesson.eventFacts?.flatMap(observedStageIds))
  return lesson.scene.actors.flatMap(actor => actor.stages.flatMap((stage,index) => {
    const time = times.get(stage.id)
    if (!time || time.cmp(0) < 0 || time.cmp(simulation.duration) > 0) return []
    if (!witnessed.has(stage.id) && (index !== 0 || stage.start.kind !== 'time')) return []
    return [{id:stage.id,stageId:stage.id,actorId:actor.id,time}]
  })).sort((a,b) => a.time.cmp(b.time))
}
