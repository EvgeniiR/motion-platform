import { appLocale } from '../i18n/locale'
import { periodTimeUnit, type Lesson, type Scalar, type Scene, type WorkTimeUnit } from './model'
import type { Rational } from './rational'
import { displayUnit } from './unitRegistry'

function sameScalar(a: Scalar, b: Scalar): boolean {
  if (typeof a === 'string' || typeof b === 'string') return a === b
  if ('param' in a || 'param' in b) return 'param' in a && 'param' in b && a.param === b.param
  return a.op === b.op && sameScalar(a.left, b.left) && sameScalar(a.right, b.right)
}

/** Match a commanded rate by its authored expression, even when two trial values coincide. */
export function workerWithRate(scene: Scene, rate: Scalar) {
  if (scene.environment !== 'work') return
  const matches = scene.actors.filter(actor =>
    actor.stages.length === 1 && sameScalar(actor.stages[0].rate, rate))
  return matches.length === 1 ? matches[0] : undefined
}

/** Identify one worker by the authored order / duration expression, independently of trial values. */
export function workerForOrderRate(scene: Scene, order: Scalar, rate: Scalar) {
  if (scene.environment !== 'work' || typeof rate === 'string' || !('op' in rate) ||
      rate.op !== 'div' || !sameScalar(rate.left, order)) return
  return workerWithRate(scene, rate)
}

/** Historically, comparison experiments report their scene period and single-clock stock targets report minutes. */
export function stockAnswerUnit({question, workComparison, scene}: Pick<Lesson, 'question' | 'workComparison' | 'scene'>): WorkTimeUnit {
  if (question.kind === 'stockTarget' && question.answerUnit) return question.answerUnit
  return workComparison || scene.period === 'day' ? periodTimeUnit(scene.period) : 'min'
}

const dayPlurals = new Intl.PluralRules('ru')

/** Full day counts read naturally in a worked answer; axes retain their unit symbol. */
export function formatWorkTime(value: Rational, unit: WorkTimeUnit, number: string): string {
  if (unit !== 'd') return number + ' ' + displayUnit(unit)
  if (appLocale() === 'en') return number + (value.abs().cmp(1) === 0 ? ' day' : ' days')
  const form = value.denominator === 1n ? dayPlurals.select(Number(value.abs().numerator % 100n)) : 'other'
  return number + (form === 'one' ? ' день' : form === 'many' ? ' дней' : ' дня')
}
