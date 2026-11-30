import { parameterIds, type Lesson } from '../domain/model'
import { trainObservationSeconds } from '../domain/train'
import { displayUnit } from '../domain/units'
import { appLocale } from '../i18n/locale'
import { q, type Rational, type RationalInput } from '../domain/rational'
import { decimalMagnitude } from './chart'

const formats = {
  ru: new Intl.NumberFormat('ru-RU', {maximumFractionDigits:2}),
  en: new Intl.NumberFormat('en-US', {maximumFractionDigits:2}),
}

export function compact(value: Rational): string {
  const rounded = formats[appLocale()]
  const n = value.toNumber()
  if (value.cmp(0) === 0 || (Math.abs(n) >= 0.01 && Math.abs(n) < 1e7)) return rounded.format(n)
  const {power, exponent} = decimalMagnitude(value)
  return rounded.format(value.div(power).toNumber()) + '·10^' + exponent
}

export function exact(value: Rational): string {
  const decimal = compact(value)
  try {
    if (parseTime(decimal).cmp(value) === 0) return decimal
  } catch { /* A very large value is still available as an exact fraction. */ }
  return value.toString()
}

export type SceneTimeUnit = 'min' | 's'

/** Use the timing scale shown to the class while replay uses exact minutes. */
export function sceneTimeUnit(lesson: Lesson): SceneTimeUnit {
  if (lesson.scene.environment !== 'rail') return 'min'
  if (lesson.question.kind === 'trainPassage') return 's'
  if (lesson.observations?.some(({quantity, minutes}) => quantity.kind === 'leftEnd' && trainObservationSeconds(q(minutes)))) return 's'
  const seconds = new Set(lesson.parameters.filter(parameter => parameter.given && displayUnit(parameter.unit, 'en') === 's')
    .map(parameter => parameter.id))
  if (lesson.relations?.some(({left, right}) => [...parameterIds(left), ...parameterIds(right)].some(id => seconds.has(id)))) return 's'
  return 'min'
}

export function timeInUnit(minutes: Rational, unit: SceneTimeUnit): Rational {
  return unit === 's' ? minutes.mul(60) : minutes
}

export function sceneTimeReading(minutes: RationalInput, unit: SceneTimeUnit): string {
  return exact(timeInUnit(q(minutes), unit)) + ' ' + displayUnit(unit)
}

export function parseTime(text: string): Rational {
  const input = text.trim()
  if (!input) throw new Error()
  if (appLocale() === 'ru') return q(input.replace(/[\u00a0\u202f]/g, '').replace(',', '.'))
  if (!input.includes(',')) return q(input)
  const parts = input.split('/').map(part => part.trim())
  for (const part of parts) {
    if (part.includes(',') && !/^[+-]?\d{1,3}(,\d{3})+(\.\d*)?([eE][+-]?\d+)?$/.test(part)) throw new Error()
  }
  return q(parts.join('/').replaceAll(',', ''))
}
