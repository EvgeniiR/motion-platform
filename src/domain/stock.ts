import { q, type Rational } from './rational'

const zero = q(0)

export function tankStock(amount: Rational, capacity: Rational): Rational {
  if (amount.cmp(0) < 0) return zero
  return amount.cmp(capacity) > 0 ? capacity : amount
}

/** Solve for a level reached along the current constant-rate leg. Times are minutes. */
export function minutesToStock(amount: Rational, target: Rational, rate: Rational, period: Rational | number): Rational | undefined {
  const change = target.sub(amount)
  if (change.cmp(0) === 0) return zero
  if (change.cmp(0) !== rate.cmp(0)) return
  return change.div(rate).mul(period)
}
