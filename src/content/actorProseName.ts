import type { Actor } from '../domain/model'
import { appLocale } from '../i18n/locale'

// These catalog labels describe roles. Names such as Wave (a vessel) and
// numbered labels such as Cyclist 1 are already noun phrases in their own right.
const roleLabels = new Set([
  'Barge', 'Blue team', 'Boat', 'Bus', 'Car', 'Car from A', 'Car from B', 'City shuttle', 'Courier', 'Cyclist',
  'Delivery driver', 'Drain', 'Electric scooter rider', 'Electric van', 'Freight train', 'Green team', 'Guide',
  'Hour hand', 'Inlet pipe', 'Inspection trolley', 'Kayak', 'Launch', 'Lead cyclist', 'Maintenance van', 'Minibus',
  'Minute hand', 'Mobile library', 'Motorboat', 'New motorboat', 'Off-road vehicle', 'Old motorboat', 'Passenger boat', 'Pontoon boat', 'Raft',
  'Measuring float', 'Buoy', 'Floating beacon', 'Research buoy', 'Radio-tagged float',
  'Rear cyclist', 'Service vehicle', 'Ship', 'Tour bus', 'Train', 'Train from Fir', 'Train from Meadow',
  'Traveller', 'Van', 'Yacht',
])
// Existing catalog families also use ordinals or a comparison to identify otherwise unnamed actors.
const qualifiedRole = /^(?:First|Second|Third|Faster|Slower) (?:bus|car|courier|craftsperson|crew|cyclist|group of cyclists|inline skater|off-road vehicle|participant|patrol|pipe|racer|racing cyclist|runner|ship|snowmobile|speed skater|technician|tourist|train|van|vessel|walker|worker|workshop)$/
const projectedRoles = new WeakMap<Actor, string>()

/** Register an actor only after displayLesson has verified and translated its original catalog name. */
export function registerActorProseName(actor: Actor): void {
  if (roleLabels.has(actor.name) || qualifiedRole.test(actor.name)) projectedRoles.set(actor, actor.name)
}

export function actorProseName(actor: Actor, position: 'start' | 'mid' = 'mid'): string {
  const label = actor.name
  if (appLocale() !== 'en' || projectedRoles.get(actor) !== label) return label
  return (position === 'start' ? 'The ' : 'the ') + label[0].toLowerCase() + label.slice(1)
}
