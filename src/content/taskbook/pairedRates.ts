import type { Scalar } from '../../domain/model'
import { resolveQuantity } from '../../domain/units'
import { add, div, sub, type SceneBuilder } from './builder'

/** Given measured rates of pairs AB, AC and BC, impose their three independent
 * equalities on positive individual rates. Use the half-sum only for initial artwork. */
export function pairedRates(b: SceneBuilder, ab: Scalar, ac: Scalar, bc: Scalar, unit: string, labels: string[]) {
  const total = div(add(add(ab, ac), bc), '2')
  const rates = [bc, ac, ab].map((without, i) => {
    const trial = resolveQuantity(sub(total, without), b.parameters, unit)
    return b.unknown('rate-' + (i + 1), labels[i], trial.toString(), unit)
  })
  b.eq(add(rates[0], rates[1]), ab, unit)
  b.eq(add(rates[0], rates[2]), ac, unit)
  b.eq(add(rates[1], rates[2]), bc, unit)
  return {rates,total}
}
