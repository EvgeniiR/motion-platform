import type { WorkTimeUnit } from '../domain/model'
import { tr } from '../i18n/messages'

/** The unit after “сколько” or “how many” in a question about duration. */
export function durationQuestionUnit(unit: WorkTimeUnit): string {
  if (unit === 'd') return tr('дней', 'days')
  return unit === 'h' ? tr('часов', 'hours') : tr('минут', 'minutes')
}

export function stockQuestionDuration(unit?: WorkTimeUnit): string {
  return unit ? tr('{{0}}', 'many {{0}}', durationQuestionUnit(unit)) : tr('времени', 'long')
}
