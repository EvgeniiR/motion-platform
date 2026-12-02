import { declaredGraphSegments } from '../domain/graphMotion'
import type { Lesson } from '../domain/model'
import { q } from '../domain/rational'
import { unitConversion } from '../domain/units'
import { speedProfileHourCount, speedProfileMinutesPerHour } from '../solver/speedProfile'
import type { VariantValues } from './model'
import { graphInputId, type VariantInput } from './sources'

const maxVerticesPerHour = 5 // A minimum of ten minutes between vertices in one hour.

function velocityGraphSegments(lesson: Lesson) {
  const { question, scene } = lesson
  if (question.kind !== 'speedProfile' && question.kind !== 'distance' && question.kind !== 'averageSpeed') return []
  if (!unitConversion(scene.unit, 'km/h')) return []
  return declaredGraphSegments(lesson, question.actorId, 'position')
}

// All declared graph vertices are rendered with their exact readings in the
// student card, even when the authored prose refers to the graph as a whole.
export function velocityGraphFigureValues(lesson: Lesson): VariantValues {
  return Object.fromEntries(velocityGraphSegments(lesson).flatMap(({ stageId, graph }) => [
    [graphInputId(stageId, 'minutes'), q(graph.endMinutes).toString()],
    [graphInputId(stageId, 'to'), q(graph.to).toString()],
  ]))
}

function* verticesPerHour(vertices: number, hours: number): Generator<number[]> {
  if (hours === 0) {
    yield []
    return
  }
  const first = Math.max(0, vertices - (hours - 1) * maxVerticesPerHour)
  const last = Math.min(vertices, maxVerticesPerHour)
  for (let count = first; count <= last; count++) {
    for (const rest of verticesPerHour(vertices - count, hours - 1)) yield [count, ...rest]
  }
}

/** Redistribute the internal vertices among the hours, keeping the trace
 * continuous and its ascent, descent and plateau order. The ordinary solver
 * checks the four descriptions and the uniqueness of their assignment. */
export function* speedProfileProposals(lesson: Lesson, inputs: VariantInput[]): Generator<VariantValues> {
  if (lesson.question.kind !== 'speedProfile') return
  const segments = velocityGraphSegments(lesson)
  const end = segments.at(-1)?.graph.endMinutes
  if (end === undefined || q(end).cmp(speedProfileHourCount * speedProfileMinutesPerHour) !== 0) return
  const keys = new Set(inputs.map(input => input.id))
  const internalTimes = segments.slice(0, -1).map(({ stageId }) => graphInputId(stageId, 'minutes'))
  if (!internalTimes.length || internalTimes.some(key => !keys.has(key))) return

  const peak = segments.map(({ graph }) => q(graph.to)).reduce((a, b) => a.cmp(b) > 0 ? a : b, q(segments[0].graph.from))
  const alternativePeaks = segments.flatMap(({ stageId, graph }, index) => {
    const key = graphInputId(stageId, 'to')
    const value = q(graph.to)
    if (!keys.has(key) || value.cmp(graph.from) <= 0 || value.cmp(peak) >= 0) return []
    const following = segments.slice(index + 1).find(({ graph }) => q(graph.to).cmp(graph.from) !== 0)
    if (!following || q(following.graph.to).cmp(value) >= 0) return []
    return [{ [key]: peak.add(peak.sub(value).div(2)).toString() }]
  })

  for (const counts of verticesPerHour(internalTimes.length, speedProfileHourCount)) {
    const times = counts.flatMap((count, hour) => Array.from({ length: count }, (_, index) =>
      String(hour * speedProfileMinutesPerHour + Math.round((index + 1) * speedProfileMinutesPerHour / (count + 1)))))
    const values = Object.fromEntries(internalTimes.map((key, index) => [key, times[index]]))
    yield values
    for (const alternative of alternativePeaks) yield { ...values, ...alternative }
  }
}
