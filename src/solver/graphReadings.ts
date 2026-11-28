import type { Actor, GraphQuantity, Lesson } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { project } from './facts'
import { participant, premises } from './intervals'

/** At a prospective vertex only earlier commands can establish the ordinate.
 * In particular a free rate later on this actor or on an independent actor
 * must never make an already determined prefix depend on a trial. */
export function provedGraphReading(lesson: Lesson, actor: Actor, before: number, time: Rational, quantity: GraphQuantity): Rational | undefined {
  try {
    const prefix = {...actor, stages:actor.stages.slice(0, before)}
    const dependsOnOthers = prefix.stages.some(({start}) => 'actorId' in start && start.actorId !== actor.id)
    const actors = dependsOnOthers ? lesson.scene.actors.map(a => a.id === actor.id ? prefix : a) : [prefix]
    const proof = premises(project({...lesson, scene:{...lesson.scene, actors}}))
    const interval = proof.intervals.find(i => !i.end || i.end.cmp(time) >= 0)
    if (!interval) return
    const motion = participant(interval, actor.id)
    const displacement = motion.rate.times(time.sub(interval.start).div(proof.period))
    if (quantity === 'position') return motion.position.plus(displacement).exact()
    return motion.distance?.add(displacement.exact().abs())
  } catch { return undefined }
}

/** Graph ordinates are absolute givens. Validate the incoming coordinate or
 * accumulated path from the existing premises, never from sample values. */
export function invalidGraphAnchor(lesson: Lesson): string | undefined {
  for (const actor of lesson.scene.actors) {
    for (const [index, stage] of actor.stages.entries()) {
      if (!stage.graph || stage.start.kind !== 'time' || typeof stage.start.minutes !== 'string') continue
      const previous = actor.stages[index - 1]?.graph
      const from = previous?.quantity === stage.graph.quantity ? q(previous.to) :
        provedGraphReading(lesson, actor, index, q(stage.start.minutes), stage.graph.quantity)
      if (!from || from.cmp(stage.graph.from) !== 0) return stage.id
    }
  }
}
