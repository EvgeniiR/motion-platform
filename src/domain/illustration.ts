import { graphAnchorReadings } from './graphSegment'
import { eventFactReading } from './eventFacts'
import { containsParameterValue, parameterDomain, type Lesson } from './model'
import { q } from './rational'
import type { Simulation } from './simulation'
import { resolveQuantity } from './units'

export type IllustrationIssue = {
  kind: 'domain' | 'relation' | 'undefinedRelation' | 'observation' | 'eventFact' | 'graph'
  id: string
}

/** Compare the particular picture to the authored premises. Never use this
 * diagnostic to infer a class answer or reject conflicting mathematical facts.
 */
export function illustrationIssues(lesson: Lesson, simulation: Simulation): IllustrationIssue[] {
  const issues: IllustrationIssue[] = []
  for (const parameter of lesson.parameters) {
    if (!containsParameterValue(parameterDomain(parameter), q(parameter.value))) {
      issues.push({kind: 'domain', id: parameter.id})
    }
  }
  for (const relation of lesson.relations ?? []) {
    try {
      const left = resolveQuantity(relation.left, lesson.parameters, relation.unit)
      const right = resolveQuantity(relation.right, lesson.parameters, relation.unit)
      if (left.cmp(right) !== 0) issues.push({kind: 'relation', id: relation.id})
    } catch (error) {
      if (!(error instanceof RangeError)) throw error
      issues.push({kind: 'undefinedRelation', id: relation.id})
    }
  }
  for (const observation of lesson.observations ?? []) {
    const {quantity} = observation
    const frame = simulation.stateAt(observation.minutes)
    const measured = quantity.kind === 'stock'
      ? frame.stock
      : frame.actors.find(actor => actor.id === quantity.actorId)?.[quantity.kind]
    if (!measured || measured.cmp(observation.value) !== 0) {
      issues.push({kind: 'observation', id: observation.id})
    }
  }
  for (const anchor of graphAnchorReadings(lesson.scene)) {
    if (q(anchor.minutes).cmp(simulation.duration) > 0 || anchor.quantity.kind === 'stock') continue
    const {actorId, kind} = anchor.quantity
    const reading = simulation.stateAt(anchor.minutes).actors.find(a => a.id === actorId)?.[kind]
    if (reading?.cmp(anchor.value) !== 0 || !simulation.events.some(e => e.stageId === anchor.id))
      issues.push({kind:'graph', id:anchor.id})
  }
  for (const fact of lesson.eventFacts ?? []) {
    const {actual, expected} = eventFactReading(lesson, simulation, fact)
    if (actual?.cmp(expected) !== 0) issues.push({kind: 'eventFact', id: fact.id})
  }
  return issues
}
