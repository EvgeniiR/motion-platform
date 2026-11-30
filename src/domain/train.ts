import type { Rational } from './rational'

/** The model coordinate of a measured train is its geometrically right end.
 * Both ends translate together when the velocity changes sign.
 */
export function trainLeftEnd<T extends {sub(length: T): T} | {minus(length: T): T}>(right: T, length: T): T {
  return 'sub' in right ? right.sub(length) : right.minus(length)
}

export function isMeasuredTrain<T extends {glyph?: unknown; length?: unknown}>(
  environment: string, actor: T | undefined,
): actor is T & {glyph: 'train'; length: NonNullable<T['length']>} {
  return environment === 'rail' && actor?.glyph === 'train' && actor.length != null
}

/** A fractional minute reading can be easier to read as a whole number of seconds. */
export function trainObservationSeconds(minutes: Rational): Rational | undefined {
  if (minutes.denominator === 1n) return
  const seconds = minutes.mul(60)
  return seconds.denominator === 1n ? seconds : undefined
}
