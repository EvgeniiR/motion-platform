import type { EventFact, Lesson } from './model'
import type { Frame, Simulation } from './simulation'
import { resolveQuantity } from './units'

export function observedStageIds(fact: EventFact): string[] {
  return fact.kind === 'elapsed' ? [fact.fromStageId, fact.toStageId] : [fact.stageId]
}

/** Read the actual starts, even if they fall beyond the playback window. */
export function measureEventFact(fact: EventFact, frames: ReadonlyMap<string, Frame> | undefined) {
  if (fact.kind === 'elapsed') {
    const from = frames?.get(fact.fromStageId)
    const to = frames?.get(fact.toStageId)
    return from && to ? to.time.sub(from.time) : undefined
  }
  return frames?.get(fact.stageId)?.actors.find(a => a.id === fact.actorId)?.distance
}

export function eventFactReading(lesson: Lesson, simulation: Simulation, fact: EventFact) {
  const unit = fact.kind === 'elapsed' ? 'min' : lesson.scene.unit
  const expected = resolveQuantity(fact.kind === 'elapsed' ? fact.minutes : fact.distance, lesson.parameters, unit)
  const actual = measureEventFact(fact, simulation.observedFrames)
  return {actual, expected, unit}
}
