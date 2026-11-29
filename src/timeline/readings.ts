import { displayQuantityUnit, displayUnit } from '../domain/units'
import { tr } from '../i18n/messages'
import { appLocale } from '../i18n/locale'
import { q, type Rational } from '../domain/rational'
import { decimalMagnitude } from './chart'
import { compact, exact } from './labels'

/** Select the displayed precision from the whole scale. Frame values never
 * decide how many digits the next frame will occupy. */
export function readingScale(span: Rational) {
  const {exponent, power} = decimalMagnitude(span.cmp(0) ? span.abs() : q(1))
  const scientific = exponent < -4 || exponent >= 7
  const digits = scientific ? 2 : 2 + Math.max(0, -exponent)
  const multiplier = q(10 ** digits).div(scientific ? power : 1)
  const decimalPlaces = 10n ** BigInt(digits)

  function live(value: Rational): string {
    const scaled = value.mul(multiplier)
    const magnitude = scaled.numerator < 0n ? -scaled.numerator : scaled.numerator
    const rounded = (2n * magnitude + scaled.denominator) / (2n * scaled.denominator)
    const sign = scaled.numerator < 0n && rounded !== 0n ? '−' : ''
    const fraction = (rounded % decimalPlaces).toString().padStart(digits, '0')
    return '≈' + sign + rounded / decimalPlaces + (appLocale() === 'en' ? '.' : ',') + fraction + (scientific ? '·10^' + exponent : '')
  }
  return {live, width: live(span.abs()).length + 1}
}

/** Short exact values fit directly on the board. A long fraction is available
 * from the time control or the exact observation at the same instant. */
export function pausedReading(value: Rational): string {
  const full = exact(value)
  if (!full.includes('/')) return full.length <= 12 ? full : '≈' + compact(value)
  // A six-place decimal can be much shorter than its reduced fraction.
  const millionths = value.mul(1000000)
  if (millionths.denominator === 1n) {
    const magnitude = millionths.numerator < 0n ? -millionths.numerator : millionths.numerator
    const decimal = (millionths.numerator < 0n ? '−' : '') + magnitude / 1000000n + (appLocale() === 'en' ? '.' : ',') +
      (magnitude % 1000000n).toString().padStart(6, '0').replace(/0+$/, '')
    if (decimal.length <= 12) return decimal
  }
  return full.length <= 12 ? full : '≈' + compact(value)
}

/** A comparison of sampled coordinates uses a common decimal precision.
 * Small fractions such as a third remain readable in their exact form. */
export function comparisonReading(value: Rational): string {
  const full = exact(value)
  if (!full.includes('/') || (value.denominator <= 12n && value.abs().numerator < 1000n)) return full
  return '≈' + compact(value)
}

/** Format a measured value together with its unit, including count-unit agreement. */
export function quantityReading(value: Rational, unit: string, format = pausedReading): string {
  return format(value) + ' ' + displayQuantityUnit(unit, value)
}

/** Continuous production can assign each contributor a fractional share of an order in items. */
export function workContributionReading(value: Rational, unit: string, format = pausedReading): string {
  const amount = quantityReading(value, unit, format)
  return value.denominator !== 1n && displayUnit(unit, 'en') === 'item'
    ? tr('экв. {{0}}', 'equiv. {{0}}', amount) : amount
}
