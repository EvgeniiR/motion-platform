import { appLocale, type AppLocale } from '../i18n/locale'
import { displayUnit } from './unitRegistry'

const messages = {
  fillTest: ['An independent fill needs an empty vessel, one inlet opened at time zero and closed at its measured volume', 'Каждый опыт начинают с пустой ёмкостью. При t = 0 открывают одну трубу и закрывают её, когда набран заданный объём'],
  fillCapacity: ['Total capacity must equal the sum of the measured volumes', 'Общая вместимость должна равняться сумме объёмов отдельных ёмкостей'],
  repeatRoute: ['A repeated route needs one participant on a road, a start at time zero, two stages of positive duration (outbound and return), and a stop mark ahead of the start', 'Для повторяющегося маршрута нужен один участник. Он стартует при t = 0, движется вперёд, затем обратно. Задайте положительную длительность обоих этапов и отметку остановки впереди старта'],
  experiment: ['Choose participants from the same experiment', 'Выберите участников одного и того же опыта'],
  graph: ['Invalid graph condition', 'Проверьте условие, заданное ломаной'],
  interval: ['Interval end must follow its start', 'Конец промежутка должен быть позже начала'],
  ordinal: ['The event number must be an integer from 1 to 9007199254740991', 'Номер события должен быть целым числом от 1 до 9007199254740991'],
  separation: ['Arc separation must range from zero to half a circle', 'Расстояние по меньшей дуге должно лежать в пределах от нуля до половины длины окружности'],
  shape: ['Invalid field', 'Проверьте поле'],
  unit: ['Incompatible units', 'Несовместимые единицы измерения'],
  number: ['Invalid number or undefined expression', 'Проверьте число или выражение'],
  reference: ['Unknown reference', 'Не найдена ссылка'],
  duplicate: ['Duplicate identifier', 'Идентификатор повторяется'],
  positive: ['Expected a positive value', 'Требуется положительное значение'],
  nonnegative: ['Expected a nonnegative value', 'Требуется неотрицательное значение'],
  bounds: ['Invalid parameter interval', 'Проверьте границы допустимых значений'],
  orderStock: ['Initial work exceeds the order size', 'В начале выполнено больше работы, чем в заказе'],
  stock: ['Initial volume exceeds capacity', 'Начальный объём превышает вместимость'],
  train: ['Select a train with a length on a railway', 'Выберите поезд с заданной длиной на железной дороге'],
  passageMarks: ['Select two distinct positions or the same mark for a post', 'Для участка выберите две отметки с разными координатами. Для столба выберите одну отметку дважды'],
  bridge: ['Use one bridge entrance and, if present, one far end after it', 'Укажите одно начало моста. Дальний край, если он есть, должен быть один и находиться после начала'],
  medium: ['Invalid value for the chosen environment', 'Значение не подходит для этой среды'],
  trainEnd: ['A left-end observation requires a rail train with a length', 'Для измерения левого конца нужен поезд с заданной длиной на железной дороге'],
  missed: ['The start condition was passed before this stage became active', 'Условие начала этого этапа выполнилось ещё до окончания предыдущего'],
  predecessor: ['A relative start needs a preceding stage', 'Для отсчёта длительности нужен предыдущий этап'],
  simultaneous: ['Incompatible rates for one actor at the same instant', 'В один момент участнику назначены разные скорости'],
  outside: ['Time outside the scene duration', 'Время за пределами шкалы сцены'],
} as const
export type DomainErrorCode = keyof typeof messages

interface UnitMismatch {
  actual: string
  expected: string
  source?: string
}

type DomainErrorContext = string | UnitMismatch

function formatDetail(context: DomainErrorContext, locale?: AppLocale): string {
  if (typeof context === 'string') return context
  const {actual, expected, source} = context
  const prefix = source ? source + ' · ' : ''
  const label = (unit: string) => locale ? displayUnit(unit, locale) : unit
  return prefix + label(actual) + ' → ' + label(expected)
}

export class DomainError extends Error {
  readonly detail: string

  constructor(readonly code: DomainErrorCode, readonly context: DomainErrorContext, readonly field?: string) {
    const detail = formatDetail(context)
    super(messages[code][0] + ': ' + detail)
    this.detail = detail
  }
}

export function domainErrorSummary(error: DomainError, locale: AppLocale = appLocale()): string {
  return messages[error.code][locale === 'ru' ? 1 : 0]
}

export function describeDomainError(error: unknown, locale: AppLocale = appLocale()): string {
  if (error instanceof DomainError) return domainErrorSummary(error, locale) + ': ' + formatDetail(error.context, locale)
  return locale === 'ru' ? 'Проверьте числа, дроби и ссылки в условии.' : 'Check the numbers, fractions and references.'
}
