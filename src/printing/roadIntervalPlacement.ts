import type { Rational } from '../domain/rational'

/** Order relative to halfway, without estimating a location on the drawing. */
export type IntervalPlacement = 'near-start' | 'halfway' | 'near-end'

export function intervalPlacement(total: Rational, fromStart: Rational): IntervalPlacement {
  const comparison = fromStart.mul(2).cmp(total)
  return comparison === 0 ? 'halfway' : comparison < 0 ? 'near-start' : 'near-end'
}

/** The offset distinguishes the sides of halfway and carries no numeric scale. */
export function qualitativeOffset(placement: IntervalPlacement | undefined) {
  return placement === 'near-start' ? -1 : placement === 'near-end' ? 1 : 0
}
