import { parameterIds, type Lesson } from '../domain/model'
import { trainObservationSeconds } from '../domain/train'
import { displayUnit, unitConversion } from '../domain/units'
import { velocitySceneUnits } from '../domain/velocityScene'
import { appLocale } from '../i18n/locale'
import { q, type Rational, type RationalInput } from '../domain/rational'
import { decimalMagnitude } from './chart'
import { rulerTicks, type Interval } from './transport'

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

export type SceneTimeUnit = 'min' | 's' | 'd'

// Exact controls for legacy second-based lessons accept fractions of minutes.
export function editableTimeUnit(unit: SceneTimeUnit): 'min' | 'd' {
  return unit === 'd' ? 'd' : 'min'
}

const unitsPerMinute = {min:q(1), s:unitConversion('min', 's')!, d:unitConversion('min', 'd')!}

/** Use the timing scale shown to the class while replay uses exact minutes. */
export function sceneTimeUnit(lesson: Lesson): SceneTimeUnit {
  const {question, scene} = lesson
  const requestedUnit = question.kind === 'parameter' && displayUnit(lesson.parameters.find(parameter => parameter.id === question.paramId)?.unit ?? '', 'en')
  if (scene.period === 'day' || (question.kind === 'stockTarget' && question.answerUnit === 'd')) return 'd'
  if (scene.environment === 'work' && requestedUnit === 'd') return 'd'
  if (scene.environment === 'road' && requestedUnit === 's' && velocitySceneUnits(scene)) return 's'
  if (scene.environment !== 'rail') return 'min'
  if (lesson.question.kind === 'trainPassage') return 's'
  if (lesson.observations?.some(({quantity, minutes}) => quantity.kind === 'leftEnd' && trainObservationSeconds(q(minutes)))) return 's'
  const seconds = new Set(lesson.parameters.filter(parameter => parameter.given && displayUnit(parameter.unit, 'en') === 's')
    .map(parameter => parameter.id))
  if (lesson.relations?.some(({left, right}) => [...parameterIds(left), ...parameterIds(right)].some(id => seconds.has(id)))) return 's'
  return 'min'
}

export function timeInUnit(minutes: Rational, unit: SceneTimeUnit): Rational {
  return unit === 'min' ? minutes : minutes.mul(unitsPerMinute[unit])
}

export function minutesFromTimeUnit(value: Rational, unit: SceneTimeUnit): Rational {
  return unit === 'min' ? value : value.div(unitsPerMinute[unit])
}

/** Keep scene coordinates in minutes while choosing round ticks in the displayed unit. */
export function sceneTimeTicks(window: Interval, divisions: number, unit: SceneTimeUnit): Rational[] {
  if (unit === 'min') return rulerTicks(window, divisions)
  return rulerTicks({start:timeInUnit(window.start, unit), end:timeInUnit(window.end, unit)}, divisions)
    .map(time => minutesFromTimeUnit(time, unit))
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
