import { DomainError } from './errors'
import { parameterIds, resolveScalar, type Parameter, type Scalar, type Scene } from './model'
import { q, type Rational } from './rational'

/** Equality used when naming a position from the givens. A shared parameter
 * identifies the same coordinate even if its numerical value is private. */
export function sameGivenQuantity(first: Scalar, second: Scalar, parameters: Parameter[], unit: string) {
  if (typeof first === 'object' && 'param' in first && typeof second === 'object' && 'param' in second && first.param === second.param) return true
  const disclosed = (value: Scalar) => parameterIds(value).every(id => parameters.find(p => p.id === id)?.given)
  return disclosed(first) && disclosed(second) && resolveQuantity(first, parameters, unit).cmp(resolveQuantity(second, parameters, unit)) === 0
}

interface Unit {
  dimensions: ReadonlyMap<string, number>
  factor: Rational
  label: string
}
type Operation = Extract<Scalar, {op: string}>['op']
type ParameterUnit = Pick<Parameter, 'id' | 'unit'>
type Locale = 'ru' | 'en'

const one: Unit = {dimensions: new Map(), factor: q(1), label: '1'}
const aliases = new Map<string, {unit: Unit; ru: string; en: string}>()

function key(label: string): string {
  return label.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu, ' ').replace(/\.$/u, '')
}

// All factors are rational multiples of metres, seconds, degrees or one job/item.
function define(dimension: string, power: number, factor: string, en: string, ru: string, synonyms = '') {
  const unit = {dimensions: power ? new Map([[dimension, power]]) : one.dimensions, factor: q(factor), label: ru}
  for (const spelling of [en, ru, ...synonyms.split('|').filter(Boolean)]) {
    aliases.set(key(spelling), {unit, en, ru})
  }
}

define('', 0, '1', '1', '1')
define('', 0, '1/100', '%', '%', 'percent|процент|проценты|процентов')
define('length', 1, '1', 'm', 'м', 'meter|meters|metre|metres|метр|метра|метры|метров')
define('length', 1, '1000', 'km', 'км', 'kilometer|kilometers|kilometre|kilometres|километр|километра|километры|километров')
define('length', 1, '1/10', 'dm', 'дм', 'decimeter|дециметр')
define('length', 1, '1/100', 'cm', 'см', 'centimeter|centimetre|сантиметр|сантиметров')
define('length', 1, '1/1000', 'mm', 'мм', 'millimeter|millimetre|миллиметр|миллиметров')
define('length', 3, '1', 'm³', 'м³', 'm^3|м^3')
define('length', 3, '1/1000', 'dm³', 'дм³', 'dm^3|дм^3')
define('length', 3, '1/1000000', 'cm³', 'см³', 'cm^3|см^3')
define('length', 3, '1/1000', 'L', 'л', 'liter|liters|litre|litres|литр|литра|литры|литров')
define('length', 3, '1/1000000', 'mL', 'мл', 'milliliter|millilitre|миллилитр|миллилитров')
define('time', 1, '1', 's', 'с', 'sec|second|seconds|сек|секунда|секунду|секунды|секунд')
define('time', 1, '60', 'min', 'мин', 'minute|minutes|минута|минуту|минуты|минут')
define('time', 1, '3600', 'h', 'ч', 'hr|hrs|hour|hours|час|часа|часов')
define('time', 1, '86400', 'd', 'сут', 'day|days|день|дня|дней|сутки|суток')
define('angle', 1, '1', '°', '°', 'deg|degree|degrees|град|градус|градуса|градусов')
define('angle', 1, '360', 'turn', 'об', 'turns|rev|revolution|revolutions|оборот|оборота|обороты|оборотов')
define('work', 1, '1', 'job', 'работы', 'jobs|work|работа|работ|объём работы')
define('count', 1, '1', 'item', 'шт.', 'items|piece|pieces|pcs|штука|штуки|штук')
define('unit', 1, '1', 'unit', 'ед.', 'units|единица|единицы|единиц')

function combine(a: Unit, op: 'mul' | 'div', b: Unit): Unit {
  const dimensions = new Map(a.dimensions)
  for (const [name, exponent] of b.dimensions) {
    const power = (dimensions.get(name) ?? 0) + (op === 'mul' ? exponent : -exponent)
    if (power) dimensions.set(name, power)
    else dimensions.delete(name)
  }
  return {dimensions, factor: a.factor[op](b.factor), label: a.label + (op === 'mul' ? '·' : '/') + b.label}
}

function splitUnit(text: string): string[] {
  return text.trim().split(/\s*([*/·⋅×⁄])\s*/u)
}

function unitOf(text: string): Unit {
  const parts = splitUnit(text)
  function atom(label: string): Unit {
    if (!label) throw new DomainError('unit', text || '∅')
    const known = aliases.get(key(label))
    if (known) return {...known.unit, label}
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
    const prefix = source ? source + ' · ' : ''
    throw new DomainError('unit', prefix + displayUnit(actual.label) + ' → ' + displayUnit(expected.label))
  }
}

/** Localize recognized symbols; an author's custom unit name stays intact. */
export function displayUnit(unit: string, locale: Locale = 'ru'): string {
  return splitUnit(unit).map((token, i) => i % 2 ? token : aliases.get(key(token))?.[locale] ?? token).join('')
}

export function sceneUnits(scene: Pick<Scene, 'unit' | 'period'>) {
  return {quantity: scene.unit, rate: scene.unit + (scene.period === 'hour' ? '/h' : '/min'), time: 'мин'}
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
