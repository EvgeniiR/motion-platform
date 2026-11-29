import { q, Rational } from '../domain/rational'

/** Return a decimal power without converting the model range to floating point. */
export function decimalMagnitude(value: Rational) {
  const absolute = value.abs()
  let exponent = absolute.numerator.toString().length - absolute.denominator.toString().length
  let power = exponent >= 0 ? new Rational(10n ** BigInt(exponent)) : new Rational(1n, 10n ** BigInt(-exponent))
  if (absolute.cmp(power) < 0) { power = power.div(10); exponent -= 1 }
  return {power, exponent}
}

export function chartScale(values: Rational[], divisions = 4) {
  let low = q(0), high = q(0)
  for (const value of values) {
    if (value.cmp(low) < 0) low = value
    if (value.cmp(high) > 0) high = value
  }
  const span = high.sub(low)
  const ideal = span.cmp(0) > 0 ? span.div(divisions) : q('1/4')
  const {power} = decimalMagnitude(ideal)
  const multiple = [1, 2, '5/2', 5, 10].find(n => power.mul(n).cmp(ideal) >= 0) ?? 10
  const step = power.mul(multiple)
  const first = low.div(step).floor()
  const ceiling = -high.div(step).mul(-1).floor()
  const last = ceiling > first ? ceiling : first + 1n
  const min = step.mul(new Rational(first))
  const max = step.mul(new Rational(last))
  const ticks = Array.from({length: Number(last - first) + 1}, (_, index) => min.add(step.mul(index)))
  return {min, max, ticks}
}
