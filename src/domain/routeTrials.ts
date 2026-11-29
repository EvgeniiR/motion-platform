import type { Actor, Scene } from './model'

/** Explicit river-current settings describe separate trials even for equal numeric currents. */
function trialKey(actor: Actor): string {
  if (actor.current !== undefined) return 'current:' + actor.id
  return actor.trialId === undefined ? '' : 'named:' + actor.trialId
}

export function differentRouteTrials(scene: Scene, firstId: string, secondId: string): boolean {
  const first = scene.actors.find(actor => actor.id === firstId)
  const second = scene.actors.find(actor => actor.id === secondId)
  return !!first && !!second && trialKey(first) !== trialKey(second)
}

export function routeTrialGroups(scene: Scene): Actor[][] {
  const grouped = new Map<string, Actor[]>([['', []]])
  for (const actor of scene.actors) {
    const key = trialKey(actor)
    const group = grouped.get(key)
    if (group) group.push(actor)
    else grouped.set(key, [actor])
  }
  return [...grouped.values()].filter(group => group.length > 0)
}
