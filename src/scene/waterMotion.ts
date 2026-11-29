import { velocityThroughWater, type ActorFrame } from '../domain/simulation'
import type { Rational } from '../domain/rational'

/** A hull follows its through-water heading. The coordinate follows its
 * shore velocity, including when a stronger current carries it backwards. */
export function waterMotion(state: ActorFrame, current: Rational) {
  const throughWater = velocityThroughWater(state, current)
  const course = state.waterMotion === 'afloat' ? throughWater?.cmp(0) ?? 0 : 0
  const shore = state.rate.cmp(0)
  const arrow = (direction: number) => direction < 0 ? '←' : '→'
  const phase = state.waterMotion === 'waiting' ? 'До старта' : state.waterMotion === 'moored' ? 'У причала' :
    !course ? (shore ? 'Дрейфует' : 'Стоит') : undefined
  const caption = phase ? phase + (phase === 'Дрейфует' ? ' '+arrow(shore) : '') :
    'Курс '+arrow(course)+' · '+(shore ? 'ход '+arrow(shore) : 'на месте')
  return {throughWater, course, shore, phase, caption}
}
