import type { Actor } from '../domain/model'
import { tr } from '../i18n/messages'

export function participantCaption(actor: Actor) {
  if (actor.name !== 'Плот' && actor.name !== 'Raft') return actor.name
  switch (actor.artwork) {
    case 'driftFloat': return tr('Измерительный поплавок', 'Measuring float')
    case 'driftBuoy': return tr('Буй', 'Buoy')
    case 'driftBeacon': return tr('Плавучий маячок', 'Floating beacon')
    case 'taggedFloat': return tr('Поплавок с радиометкой', 'Radio-tracked float')
    default: return actor.name
  }
}
