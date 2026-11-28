export type RationalInput = Rational | string | number

function gcd(a: bigint, b: bigint): bigint {
  if (a < 0n) a = -a
  if (b < 0n) b = -b
  while (b !== 0n) [a, b] = [b, a % b]
  return a
}

/** An immutable, reduced fraction. Only presentation code needs toNumber(). */
export class Rational {
  readonly numerator: bigint
  readonly denominator: bigint

  constructor(numerator: bigint, denominator = 1n) {
    if (denominator === 0n) throw new RangeError('Division by zero')
    const factor = gcd(numerator, denominator) * (denominator < 0n ? -1n : 1n)
    this.numerator = numerator / factor
    this.denominator = denominator / factor
  }

  add(value: RationalInput): Rational {
    const b = q(value)
    return new Rational(this.numerator * b.denominator + b.numerator * this.denominator, this.denominator * b.denominator)
  }

  sub(value: RationalInput): Rational {
    const b = q(value)
    return new Rational(this.numerator * b.denominator - b.numerator * this.denominator, this.denominator * b.denominator)
  }

  mul(value: RationalInput): Rational {
    const b = q(value)
    return new Rational(this.numerator * b.numerator, this.denominator * b.denominator)
  }

  div(value: RationalInput): Rational {
    const b = q(value)
    return new Rational(this.numerator * b.denominator, this.denominator * b.numerator)
  }

  cmp(value: RationalInput): -1 | 0 | 1 {
    const b = q(value)
    const difference = this.numerator * b.denominator - b.numerator * this.denominator
    return difference < 0n ? -1 : difference > 0n ? 1 : 0
  }

  abs(): Rational {
    return this.numerator < 0n ? new Rational(-this.numerator, this.denominator) : this
  }

  floor(): bigint {
    const quotient = this.numerator / this.denominator
    return this.numerator % this.denominator < 0n ? quotient - 1n : quotient
  }

  mod(value: RationalInput): Rational {
    const divisor = q(value)
    if (divisor.numerator <= 0n) throw new RangeError('Modulus must be positive')
    return this.sub(divisor.mul(new Rational(this.div(divisor).floor())))
  }

  toNumber(): number {
    const n = Number(this.numerator)
    const d = Number(this.denominator)
    if (Number.isFinite(n) && Number.isFinite(d)) return n / d
    // Scale both operands independently to preserve ratios such as 10^400 / (10^400+1).
    const numerator = this.numerator.toString().replace('-', '')
    const denominator = this.denominator.toString()
    const leading = (s: string) => Number(s[0] + '.' + s.slice(1, 17))
    const mantissa = leading(numerator) / leading(denominator)
    const sign = this.numerator < 0n ? -1 : 1
    return sign * Number(mantissa.toString() + 'e' + (numerator.length - denominator.length))
  }

  toString(): string {
    return this.denominator === 1n ? String(this.numerator) : this.numerator + '/' + this.denominator
  }

  toJSON(): string {
    return this.toString()
  }
}

function parseDecimal(text: string): Rational {
  const match = /^([+-]?)(\d*)(?:[.,](\d*))?(?:[eE]([+-]?\d+))?$/.exec(text.trim())
  if (!match || !(match[2] || match[3])) throw new TypeError('Invalid rational literal: ' + text)
  const digits = match[2] + (match[3] ?? '')
  const exponent = Number(match[4] ?? 0) - (match[3]?.length ?? 0)
  if (Math.abs(exponent) > 4096 || digits.length > 4096) throw new RangeError('Rational literal is too large')
  const n = BigInt((match[1] === '-' ? '-' : '') + digits)
  return exponent >= 0
    ? new Rational(n * 10n ** BigInt(exponent))
    : new Rational(n, 10n ** BigInt(-exponent))
}

export function q(value: RationalInput): Rational {
  if (value instanceof Rational) return value
  if (typeof value === 'number' && !Number.isFinite(value)) throw new RangeError('Expected a finite number')
  const parts = String(value).split('/')
  if (parts.length === 1) return parseDecimal(parts[0])
  if (parts.length === 2) return parseDecimal(parts[0]).div(parseDecimal(parts[1]))
  throw new TypeError('Invalid fraction: ' + value)
}
