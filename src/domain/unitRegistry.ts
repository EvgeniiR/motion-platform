import { appLocale, type AppLocale } from '../i18n/locale'
import { q, type Rational } from './rational'

export interface UnitScale {
  dimensions: ReadonlyMap<string, number>
  factor: Rational
}

const aliases = new Map<string, {scale: UnitScale; ru: string; en: string; plural?: string}>()

function key(label: string): string {
  return label.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu, ' ').replace(/\.$/u, '')
}

// All factors are rational multiples of metres, seconds, degrees or one job/item.
function define(dimension: string, power: number, factor: string, en: string, ru: string, synonyms = '', plural?: string) {
  const scale = {dimensions: new Map(power ? [[dimension, power]] : []), factor: q(factor)}
  for (const spelling of [en, ru, ...synonyms.split('|').filter(Boolean)]) {
    aliases.set(key(spelling), {scale, en, ru, plural})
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
define('angle', 1, '360', 'turn', 'об', 'turns|rev|revolution|revolutions|оборот|оборота|обороты|оборотов', 'turns')
define('work', 1, '1', 'job', 'ед. работы', 'jobs|work|работа|работы|работ|объём работы', 'jobs')
define('count', 1, '1', 'item', 'шт.', 'items|piece|pieces|pcs|штука|штуки|штук', 'items')
define('unit', 1, '1', 'unit', 'ед.', 'units|единица|единицы|единиц', 'units')
define('person', 1, '1', 'person', 'чел.', 'people|человек|человека', 'people')

export function findUnitScale(label: string): UnitScale | undefined {
  return aliases.get(key(label))?.scale
}

/** Individual people and items are discrete. Rates and work fractions are continuous. */
export function isCountUnit(unit: string): boolean {
  const dimensions = findUnitScale(unit)?.dimensions
  return dimensions?.get('count') === 1 || dimensions?.get('person') === 1
}

export function splitUnit(text: string): string[] {
  return text.trim().split(/\s*([*/·⋅×⁄])\s*/u)
}

let previousWorkUnitWording = false

export function usesPreviousWorkUnitWording(): boolean {
  return previousWorkUnitWording
}

/** Historical Russian unit display for exact comparisons against saved statements. */
export function withPreviousWorkUnitWording<T>(render: () => T): T {
  const before = previousWorkUnitWording
  previousWorkUnitWording = true
  try { return render() } finally { previousWorkUnitWording = before }
}

function localizedUnit(unit: string, locale: AppLocale, quantity?: {value?: Rational}): string {
  const parts = splitUnit(unit)
  const countNumerator = quantity && (parts.length === 1 || parts[1] === '/' || parts[1] === '⁄')
  return parts.map((token, i) => {
    const entry = i % 2 === 0 ? aliases.get(key(token)) : undefined
    if (previousWorkUnitWording && locale === 'ru' && entry?.en === 'job') return 'работы'
    if (i === 0 && countNumerator) {
      if (locale === 'en' && quantity.value?.abs().cmp(1) !== 0 && entry?.plural) return entry.plural
      if (locale === 'ru' && entry?.en === 'job' && quantity.value && quantity.value.denominator !== 1n) return 'работы'
    }
    return entry?.[locale] ?? token
  }).join('')
}

/** Localize recognized symbols while retaining authored custom unit names. */
export function displayUnit(unit: string, locale: AppLocale = appLocale()): string {
  return localizedUnit(unit, locale)
}

/** Name a measured quantity in prose. Count units in English agree with the magnitude. */
export function displayQuantityUnit(unit: string, value?: Rational, locale: AppLocale = appLocale()): string {
  return localizedUnit(unit, locale, {value})
}
