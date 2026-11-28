import type { Actor, GraphQuantity, Lesson } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { project, type Problem } from './facts'
import { participant, premises } from './intervals'
import { reduceGivens } from './relations'

/** At a prospective vertex only earlier commands can establish the ordinate.
 * In particular a free rate later on this actor or on an independent actor
 * must never make an already determined prefix depend on a trial. */
export function provedGraphReading(lesson: Lesson, actor: Actor, before: number, time: Rational, quantity: GraphQuantity, excludeAnchor?: string): Rational | undefined {
  const prefix = {...actor, stages:actor.stages.slice(0, before)}
  const dependsOnOthers = prefix.stages.some(({start}) => 'actorId' in start && start.actorId !== actor.id)
  const actors = dependsOnOthers ? lesson.scene.actors.map(a => a.id === actor.id ? prefix : a) : [prefix]
  // A straight route's drawing extent does not constrain its unwrapped position.
  const scene = {...lesson.scene, extent:'1', actors}
  function read(problem: Problem) {
    const proof = premises({...problem, scene})
    if (prefix.stages.some(stage => {
      const start = proof.starts.get(stage.id)
      return !start || start.time.cmp(time) > 0
    })) return
    const interval = proof.intervals.find(i => !i.end || i.end.cmp(time) >= 0)
    if (!interval) return
    const motion = participant(interval, actor.id)
    const displacement = motion.rate.times(time.sub(interval.start).div(proof.period))
    return quantity === 'position' ? motion.position.plus(displacement).exact() : motion.distance?.add(displacement.exact().abs())
  }
  const full = project(lesson)
  full.graphAnchors = full.graphAnchors?.filter(reading => reading.id !== excludeAnchor)
  try {
    const direct = read(full)
    if (direct) return direct
  } catch { /* Earlier motion may become exact after the given equalities are reduced. */ }
  if (!lesson.observations?.length && !lesson.relations?.length && !lesson.eventFacts?.length && !full.graphAnchors?.length) return
  try { return read(reduceGivens(full).problem) } catch { return undefined }
}

/** Graph ordinates are absolute givens. Validate the incoming coordinate or
 * accumulated path when the independent premises determine it. Otherwise
 * this vertex adds its own equation for the incoming motion. */
export function invalidGraphAnchor(lesson: Lesson): string | undefined {
  for (const actor of lesson.scene.actors) {
    for (const [index, stage] of actor.stages.entries()) {
      if (!stage.graph || stage.start.kind !== 'time' || typeof stage.start.minutes !== 'string') continue
      const previous = actor.stages[index - 1]?.graph
      const from = previous?.quantity === stage.graph.quantity ? q(previous.to) :
        provedGraphReading(lesson, actor, index, q(stage.start.minutes), stage.graph.quantity, stage.id)
      if (from && from.cmp(stage.graph.from) !== 0) return stage.id
    }
  }
}
