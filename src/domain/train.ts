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
