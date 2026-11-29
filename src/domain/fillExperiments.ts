import { DomainError } from './errors'
import { type Actor, type Lesson } from './model'
import { q } from './rational'
import { resolveQuantity, sceneUnits } from './units'

/** Each independent experiment meters one inlet into its own empty vessel and closes at its
 * measured volume. The actor coordinate is exactly its vessel content on the shared elapsed-time axis. */
export function fillExperimentCapacity(actor: Actor) {
  const stop = actor.stages.at(-1)?.start
  if (stop?.kind === 'distance' && stop.actorId === actor.id) return stop.distance
}

export function validateIndependentFills({scene, parameters}: Lesson) {
  if (scene.independentStocks === undefined) return
  if (scene.independentStocks !== true || !['tank','work'].includes(scene.environment) || !scene.actors.length)
    throw new DomainError('medium', 'independentStocks')
  const units = sceneUnits(scene)
  const quantity = (value: Parameters<typeof resolveQuantity>[0]) => resolveQuantity(value, parameters, units.quantity)
  if (quantity(scene.initialStock ?? '0').cmp(0) !== 0) throw new DomainError('fillTest', 'initialStock')
  if (scene.environment === 'work') return
  let total = q(0)
  for (const actor of scene.actors) {
    const capacity = fillExperimentCapacity(actor)
    const [open, close] = actor.stages
    if (actor.glyph !== 'inlet' || actor.stages.length !== 2 || quantity(actor.initial).cmp(0) !== 0 ||
      open.start.kind !== 'time' || resolveQuantity(open.start.minutes, parameters, 'min').cmp(0) !== 0 ||
      resolveQuantity(open.rate, parameters, units.rate).cmp(0) <= 0 ||
      resolveQuantity(close.rate, parameters, units.rate).cmp(0) !== 0 || capacity === undefined || quantity(capacity).cmp(0) <= 0)
      throw new DomainError('fillTest', actor.name)
    total = total.add(quantity(capacity))
  }
  if (total.cmp(quantity(scene.extent)) !== 0) throw new DomainError('fillCapacity', 'extent')
}
