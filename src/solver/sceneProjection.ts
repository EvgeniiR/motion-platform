import { tr } from '../i18n/messages'
import type { Actor, Lesson, Scene, Trigger } from '../domain/model'
import { q } from '../domain/rational'
import { sceneUnits } from '../domain/units'
import { reader, type Problem, Unproved } from './facts'
import { participant, premises, type Premises } from './intervals'

/** Build display-only physical inputs, without substituting an arbitrary value
 * for a free symbol. Cancellations occur after conversion to common units. */
export function absoluteScene(problem: Problem, visible?: Premises): Scene {
  const {scene} = problem
  const units = sceneUnits(scene)
  const read = reader(problem)
  const exact = (s: Scene['extent'], unit: string) => read(s, unit).exact().toString()
  function trigger(t: Trigger): Trigger {
    if (t.kind === 'time' || t.kind === 'afterPrevious') return {...t, minutes: exact(t.minutes, units.time)}
    if (t.kind === 'distance') return {...t, distance: exact(t.distance, units.quantity)}
    return {...t}
  }
  return {
    ...scene, extent: exact(scene.extent, units.quantity),
    ...(scene.current !== undefined && {current: exact(scene.current, units.rate)}),
    ...(scene.initialStock !== undefined && {initialStock: exact(scene.initialStock, units.quantity)}),
    landmarks: scene.landmarks.map(mark => ({...mark, at: exact(mark.at, units.quantity)})),
    actors: scene.actors.map(actor => ({
      ...actor, initial: exact(actor.initial, units.quantity),
      ...(actor.current !== undefined && {current: exact(actor.current, units.rate)}),
      ...(actor.length !== undefined && {length: exact(actor.length, units.quantity)}),
      stages: actor.stages.flatMap(stage => {
        const start = visible?.starts.get(stage.id)
        if (visible && (!start || start.time.cmp(scene.duration) > 0)) return []
        return [{id:stage.id, ...(stage.docked !== undefined && {docked:stage.docked}), start: start && stage.start.kind !== 'afterPrevious' ? {kind:'time' as const, minutes:start.time.toString()} : trigger(stage.start),
          rate: exact(stage.rate, units.rate), ...(stage.artwork && {artwork:stage.artwork})}]
      }),
    })),
  }
}

/** The signed unwrapped coordinate in the moving frame is xᵢ−x₀. On every
 * proved interval its rate is vᵢ−v₀, even if both absolute rates are unknown. */
export function relativeMotion(problem: Problem): Scene {
  const {scene} = problem
  if (scene.actors.length < 2 || (scene.environment !== 'ring' &&
      (scene.environment !== 'lake' || scene.landmarks.length || !scene.actors.every(actor => actor.glyph === 'boat' && actor.length))))
    throw new Unproved(tr('Для этой сцены подвижная система отсчёта недоступна.', 'A moving reference frame is unavailable for this scene.'))
  const trace = premises(problem)
  const reference = scene.actors[0].id
  const read = reader(problem)
  const actors: Actor[] = scene.actors.map((actor, index) => {
    const start = trace.intervals[0]
    const initial = participant(start, actor.id).position.minus(participant(start, reference).position).exact()
    const stages: Actor['stages'] = []
    let previousRate = q(0)
    for (const interval of trace.intervals) {
      const difference = participant(interval, actor.id).rate.minus(participant(interval, reference).rate)
      // A later unproved rate is outside this display's validity. If it is
      // proved, retain it so an extended proof timeline has the true switch.
      if (difference.terms.size && interval.start.cmp(scene.duration) > 0) break
      const rate = difference.exact()
      if (rate.cmp(previousRate) === 0) continue
      stages.push({id: 'relative-' + index + '-' + stages.length, start: {kind:'time', minutes:interval.start.toString()}, rate:rate.toString()})
      previousRate = rate
    }
    return {...actor, initial:initial.toString(), stages,
      ...(actor.length !== undefined && {length: read(actor.length, scene.unit).exact().toString()}),
    }
  })
  return {environment:scene.environment, unit:scene.unit, period:scene.period, duration:scene.duration,
    extent:trace.extent.toString(), landmarks:[], actors, ...(scene.artwork && {artwork:scene.artwork})}
}

export function displayLesson(source: Pick<Lesson, 'id'|'title'|'observations'>, scene: Scene, absolute: boolean): Lesson {
  return {id:source.id, title:source.title, parameters:[], scene, question:{kind:'custom',text:''},
    ...(absolute && source.observations && {observations: source.observations})}
}
