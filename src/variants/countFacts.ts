import { displayLesson } from '../content/builtinLocale'
import type { Lesson } from '../domain/model'
import { q } from '../domain/rational'
import { displayUnit } from '../domain/units'
import { tr } from '../i18n/messages'
import { VariantValueError } from './sources'

/** Discrete givens whose units alone allow fractions. The catalog conditions
 * count particular events or explicitly assert whole hourly output. */
const catalogCountGivens: Readonly<Record<string, {id: string; minimum: number; unit?: string}>> = {
  'exercise-clock-coincidences-1': {id:'n', minimum:1},
  'exercise-clock-coincidences-2': {id:'n', minimum:1},
  'exercise-race-finishes-1': {id:'count', minimum:2},
  'exercise-race-finishes-2': {id:'count', minimum:2},
  'exercise-gosha-problems': {id:'adv', minimum:1, unit:'item/h'},
}

function catalogCountUnit(unit: string): boolean {
  const name = displayUnit(unit, 'en')
  return name === 'item' || name === 'person'
}

function checkCount(value: string, label: string): void {
  const amount = q(value)
  if (amount.denominator !== 1n || amount.cmp(0) < 0)
    throw new VariantValueError(tr('Величина «{{0}}» должна быть целым неотрицательным числом.', '“{{0}}” must be a nonnegative whole number.', label))
}

export function checkCountFacts(lesson: Lesson, sourceId: string | undefined): void {
  if (!sourceId) return
  const givens = displayLesson(lesson).parameters.filter(p => p.given)
  // These catalogue fields name people and completed pieces. Other scenes can
  // use the same units to express continuous progress on a piece of work.
  for (const {value, label, unit} of givens) {
    if (catalogCountUnit(unit)) checkCount(value, label)
  }
  const count = catalogCountGivens[sourceId]
  if (count) {
    const given = givens.find(p => p.id === count.id && displayUnit(p.unit, 'en') === (count.unit ?? '1'))
    if (given) {
      const amount = q(given.value)
      if (amount.denominator !== 1n || amount.cmp(count.minimum) < 0)
        throw new VariantValueError(tr('Введите целое число не меньше {{0}}.', 'Enter a whole number of at least {{0}}.', count.minimum))
    }
  }
  if (sourceId === 'exercise-team-transfer') {
    const value = (id: string) => givens.find(p => p.id === id && displayUnit(p.unit, 'en') === 'person')?.value
    const first = value('one')
    const second = value('two')
    const transfer = value('move')
    if (first && second && transfer) {
      if (q(first).cmp(0) <= 0 || q(second).cmp(0) <= 0 || q(transfer).cmp(0) <= 0)
        throw new VariantValueError(tr('В каждой бригаде и при переходе нужен хотя бы один рабочий.', 'Each team and the transfer must include at least one worker.'))
      if (q(transfer).cmp(second) >= 0)
        throw new VariantValueError(tr('После перехода во второй бригаде должны остаться рабочие.', 'Some workers must remain on the second team after the transfer.'))
      // Under equal per-person rates, equal orders and a positive transfer
      // time, the receiving team must be behind until the transfer.
      if (q(first).cmp(second) >= 0)
        throw new VariantValueError(tr('До перехода первая бригада должна быть меньше второй.', 'The first team must be smaller than the second before the transfer.'))
    }
  }
}

export function checkCountAnswer(lesson: Lesson, sourceId: string | undefined, answer: string): void {
  const {question} = lesson
  if (!sourceId || question.kind !== 'parameter') return
  const asked = displayLesson(lesson).parameters.find(p => p.id === question.paramId)
  if (asked && catalogCountUnit(asked.unit)) checkCount(answer, asked.label)
}
