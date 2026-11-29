import type { Actor } from '../domain/model'
import type { Rational } from '../domain/rational'
import type { SceneEvent } from '../domain/simulation'

export function actorArtworkAt(actor: Actor, events: readonly SceneEvent[], time: Rational) {
  if (!actor.stages.some(stage => stage.artwork)) return actor.artwork
  // Use the compiled transition, including reach triggers and substituted givens.
  // Waiting participants retain their initial icon until their first stage starts.
  for (let i = events.length - 1; i >= 0; i--) {
    const event = events[i]
    if (event.actorId === actor.id && event.time.cmp(time) <= 0) {
      return actor.stages.find(stage => stage.id === event.stageId)?.artwork ?? actor.artwork
    }
  }
  return actor.artwork
}
