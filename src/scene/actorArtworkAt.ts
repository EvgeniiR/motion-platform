import type { Actor } from '../domain/model'
import type { Rational } from '../domain/rational'
import type { SceneEvent } from '../domain/simulation'

export function actorStageAt(actor: Actor, events: readonly SceneEvent[], time: Rational) {
  // Use the compiled transition, including reach triggers and substituted givens.
  for (let i = events.length - 1; i >= 0; i--) {
    const event = events[i]
    if (event.actorId === actor.id && event.time.cmp(time) <= 0) {
      return actor.stages.find(stage => stage.id === event.stageId)
    }
  }
}

export function actorArtworkAt(actor: Actor, events: readonly SceneEvent[], time: Rational) {
  if (!actor.stages.some(stage => stage.artwork)) return actor.artwork
  return actorStageAt(actor, events, time)?.artwork ?? actor.artwork
}
