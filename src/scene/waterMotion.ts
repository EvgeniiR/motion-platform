import { tr } from '../i18n/messages'
import { velocityThroughWater, type ActorFrame } from '../domain/simulation'
import type { Rational } from '../domain/rational'

/** A hull follows its through-water heading. The coordinate follows its
 * shore velocity, including when a stronger current carries it backwards. */
export function waterMotion(state: ActorFrame, current: Rational) {
  const throughWater = velocityThroughWater(state, current)
  const course = state.waterMotion === 'afloat' ? throughWater?.cmp(0) ?? 0 : 0
  const shore = state.rate.cmp(0)
  const arrow = (direction: number) => direction < 0 ? '←' : '→'
  const phase = state.waterMotion === 'waiting' ? tr('Ждёт старта', 'Waiting to depart') : state.waterMotion === 'moored' ? tr('У причала', 'Moored') :
    !course ? (shore ? tr('Дрейфует', 'Drifting') : tr('Стоит', 'Stationary')) : undefined
  const caption = phase ? phase + (state.waterMotion === 'afloat' && !course && shore ? ' '+arrow(shore) : '') :
    tr('Курс ', 'Heading ')+arrow(course)+' · '+(shore ? tr('ход ', 'motion ')+arrow(shore) : tr('на месте', 'stationary'))
  return {throughWater, course, shore, phase, caption}
}
