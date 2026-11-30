import type { Lesson } from '../../domain/model'
import { withoutSceneArtwork } from '../../domain/sceneArtwork'

/** Match the authored premises and process without depending on a document identity,
 * disclosed numbers, private samples or playback horizon. */
export function exercisePremiseShape(lesson: Lesson): string {
  const {duration: _duration, actors, ...scene} = withoutSceneArtwork(lesson).scene
  return JSON.stringify({
    scene: {...scene, actors: actors.map(({name: _name, color: _color, trialId: _trial, ...actor}) => actor)},
    parameters: lesson.parameters.map(({id, unit, given, role, domain}) => ({id, unit, given, role, domain})),
    question: lesson.question,
    relations: lesson.relations ?? [],
    eventFacts: lesson.eventFacts ?? [],
    observations: lesson.observations ?? [],
    workComparison: lesson.workComparison,
  }, (_key, value: unknown) => value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))) : value)
}
