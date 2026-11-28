import type { Actor, Lesson, Scene, Trigger } from '../domain/model'
import { q } from '../domain/rational'
import { sceneUnits } from '../domain/units'
import { reader, type Problem, Unproved } from './facts'
import { participant, premises } from './intervals'

/** Build display-only physical inputs, without substituting an arbitrary value
 * for a free symbol. Cancellations occur after conversion to common units. */
export function absoluteScene(problem: Problem): Scene {
  const {scene} = problem
  const units = sceneUnits(scene)
  const read = reader(problem)
  const exact = (s: Scene['extent'], unit: string) => read(s, unit).exact().toString()
  function trigger(t: Trigger): Trigger {
    if (t.kind === 'time') return {...t, minutes: exact(t.minutes, units.time)}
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
      ...(actor.length !== undefined && {length: exact(actor.length, units.quantity)}),
      stages: actor.stages.map(stage => ({...stage, start: trigger(stage.start), rate: exact(stage.rate, units.rate)})),
    })),
  }
}

/** The signed unwrapped coordinate in the moving frame is xᵢ−x₀. On every
 * proved interval its rate is vᵢ−v₀, even if both absolute rates are unknown. */
export function relativeRing(problem: Problem): Scene {
  const {scene} = problem
  if (scene.environment !== 'ring' || scene.actors.length < 2) throw new Unproved('Нужны участники на круговой трассе.')
  const trace = premises(problem)
  const reference = scene.actors[0].id
  const read = reader(problem)
  const actors: Actor[] = scene.actors.map((actor, index) => {
    const start = trace.intervals[0]
    const initial = participant(start, actor.id).position.minus(participant(start, reference).position).exact()
    const stages: Actor['stages'] = []
    let previousRate = q(0)
    for (const interval of trace.intervals) {
      if (interval.start.cmp(scene.duration) > 0) break
      const rate = participant(interval, actor.id).rate.minus(participant(interval, reference).rate).exact()
      if (rate.cmp(previousRate) === 0) continue
      stages.push({id: 'relative-' + index + '-' + stages.length, start: {kind:'time', minutes:interval.start.toString()}, rate:rate.toString()})
      previousRate = rate
    }
    return {...actor, initial:initial.toString(), stages,
      ...(actor.length !== undefined && {length: read(actor.length, scene.unit).exact().toString()}),
    }
  })
  return {environment:'ring', unit:scene.unit, period:scene.period, duration:scene.duration,
    extent:trace.extent.toString(), landmarks:[], actors}
}

export function displayLesson(source: Pick<Lesson, 'id'|'title'|'observations'>, scene: Scene, absolute: boolean): Lesson {
  return {id:source.id, title:source.title, parameters:[], scene, question:{kind:'custom',text:''},
    ...(absolute && source.observations && {observations: source.observations})}
}
