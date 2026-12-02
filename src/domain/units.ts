import { DomainError } from './errors'
import { parameterIds, periodTimeUnit, resolveScalar, type Parameter, type Scalar, type Scene } from './model'
import { q, type Rational } from './rational'
import { findUnitScale, splitUnit, type UnitScale } from './unitRegistry'

export { displayQuantityUnit, displayUnit } from './unitRegistry'

/** Equality used when naming a position from the givens. A shared parameter
 * identifies the same coordinate even if its numerical value is private. */
export function sameGivenQuantity(first: Scalar, second: Scalar, parameters: Parameter[], unit: string) {
  if (typeof first === 'object' && 'param' in first && typeof second === 'object' && 'param' in second && first.param === second.param) return true
  const disclosed = (value: Scalar) => parameterIds(value).every(id => parameters.find(p => p.id === id)?.given)
  return disclosed(first) && disclosed(second) && resolveQuantity(first, parameters, unit).cmp(resolveQuantity(second, parameters, unit)) === 0
}

interface Unit extends UnitScale {
  label: string
}
type Operation = Extract<Scalar, {op: string}>['op']
type ParameterUnit = Pick<Parameter, 'id' | 'unit'>

const one: Unit = {dimensions: new Map(), factor: q(1), label: '1'}

function combine(a: Unit, op: 'mul' | 'div', b: Unit): Unit {
  const dimensions = new Map(a.dimensions)
  for (const [name, exponent] of b.dimensions) {
    const power = (dimensions.get(name) ?? 0) + (op === 'mul' ? exponent : -exponent)
    if (power) dimensions.set(name, power)
    else dimensions.delete(name)
  }
  return {dimensions, factor: a.factor[op](b.factor), label: a.label + (op === 'mul' ? '·' : '/') + b.label}
}

function unitOf(text: string): Unit {
  const parts = splitUnit(text)
  function atom(label: string): Unit {
    if (!label) throw new DomainError('unit', text || '∅')
    const known = findUnitScale(label)
    if (known) return {...known, label}
    return {dimensions: new Map([['custom:' + label.trim().replace(/\s+/gu, ' '), 1]]), factor: q(1), label}
  }
  let result = atom(parts[0])
  for (let i = 1; i < parts.length; i += 2) {
    result = combine(result, parts[i] === '/' || parts[i] === '⁄' ? 'div' : 'mul', atom(parts[i + 1]))
  }
  return result
}

function compatible(first: Unit, second: Unit): boolean {
  return first.dimensions.size === second.dimensions.size &&
    [...first.dimensions].every(([name, power]) => second.dimensions.get(name) === power)
}

/** Number of target units in one source unit, or undefined for different dimensions. */
export function unitConversion(from: string, to: string): Rational | undefined {
  const source = unitOf(from || '1')
  const target = unitOf(to || '1')
  return compatible(source, target) ? source.factor.div(target.factor) : undefined
}

function ensureCompatible(actual: Unit, expected: Unit, source?: string) {
  if (!compatible(actual, expected)) {
    throw new DomainError('unit', {actual: actual.label, expected: expected.label, source}, source)
  }
}

export function sceneUnits(scene: Pick<Scene, 'unit' | 'period'>) {
  return {quantity: scene.unit, rate: scene.unit + '/' + periodTimeUnit(scene.period), time: 'мин'}
}

interface Leaf {value: string | {param: string}; unit?: Unit}
interface Branch {op: Operation; left: Term; right: Term; unit?: Unit}
type Term = Leaf | Branch

/** A missing unit is contextual, as for a bare literal or a legacy blank unit.
 * Addition inherits the enclosing unit. In a product with two dimensioned
 * operands each factor is evaluated in its own authored unit before conversion.
 */
function infer(value: Scalar, parameters: ReadonlyMap<string, string>): Term {
  if (typeof value === 'string') return {value}
  if ('param' in value) {
    const label = parameters.get(value.param)
    if (label === undefined) throw new DomainError('reference', value.param)
    return label.trim() ? {value, unit: unitOf(label)} : {value}
  }
  const {op} = value
  const left = infer(value.left, parameters)
  const right = infer(value.right, parameters)
  let unit: Unit | undefined
  if (op === 'add' || op === 'sub') {
    if (left.unit && right.unit) ensureCompatible(right.unit, left.unit)
    unit = left.unit ?? right.unit
  } else if (left.unit && right.unit) {
    unit = combine(left.unit, op, right.unit)
  } else if (left.unit?.dimensions.size || right.unit?.dimensions.size || (op === 'div' && left.unit)) {
    unit = combine(left.unit ?? one, op, right.unit ?? one)
  }
  return {op, left, right, unit}
}

function scaled(value: Scalar, factor: Rational): Scalar {
  return factor.cmp(1) === 0 ? value : {op: 'mul', left: value, right: factor.toString()}
}

function bind(term: Term, expected: Unit): Scalar {
  if (term.unit) {
    const source = 'value' in term && typeof term.value !== 'string' ? term.value.param : undefined
    ensureCompatible(term.unit, expected, source)
  }
  if ('value' in term) return term.unit ? scaled(term.value, term.unit.factor.div(expected.factor)) : term.value
  const {op, left, right} = term
  if (op === 'add' || op === 'sub') return {op, left: bind(left, expected), right: bind(right, expected)}
  if (op === 'mul' && left.unit && !left.unit.dimensions.size && !right.unit) {
    return {op, left: bind(left, one), right: bind(right, expected)}
  }
  if (!right.unit?.dimensions.size) {
    return {op, left: bind(left, expected), right: bind(right, one)}
  }
  if (op === 'mul' && !left.unit?.dimensions.size) {
    return {op, left: bind(left, one), right: bind(right, expected)}
  }
  const natural = term.unit!
  return scaled({op, left: bind(left, left.unit ?? one), right: bind(right, right.unit)}, natural.factor.div(expected.factor))
}

/** Project scalar references onto a coordinate, rate or time scale without
 * reading parameter values. The returned AST can be evaluated numerically or
 * symbolically; its refs still denote the original raw parameter magnitudes.
 */
export function normalizeScalar(value: Scalar, parameters: readonly ParameterUnit[], expectedUnit: string): Scalar {
  const expected = unitOf(expectedUnit || '1')
  const units = new Map(parameters.map(p => [p.id, p.unit]))
  return bind(infer(value, units), expected)
}

export function resolveQuantity(value: Scalar, parameters: readonly Parameter[], expectedUnit: string): Rational {
  return resolveScalar(normalizeScalar(value, parameters, expectedUnit), parameters)
}
