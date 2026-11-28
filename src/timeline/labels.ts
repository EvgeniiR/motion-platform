import { q, type Rational } from '../domain/rational'
import { decimalMagnitude } from './chart'

const rounded = new Intl.NumberFormat('ru-RU', {maximumFractionDigits: 2})

export function compact(value: Rational): string {
  const n = value.toNumber()
  if (value.cmp(0) === 0 || (Math.abs(n) >= 0.01 && Math.abs(n) < 1e7)) return rounded.format(n)
  const {power, exponent} = decimalMagnitude(value)
  return rounded.format(value.div(power).toNumber()) + '·10^' + exponent
}

export function exact(value: Rational): string {
  const decimal = compact(value)
  const plain = decimal.replace(/[\s\u00a0\u202f]/g, '').replace(',', '.')
  try {
    if (q(plain).cmp(value) === 0) return decimal
  } catch { /* A very large value is still available as an exact fraction. */ }
  return value.toString()
}

export function parseTime(text: string): Rational {
  if (!text.trim()) throw new Error()
  return q(text.trim().replace(',', '.'))
}
