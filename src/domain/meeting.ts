import { DomainError } from './errors'
import { isCyclic, isLinearRoute, type Environment } from './model'
import type { Rational } from './rational'

export function meetingOrdinal(value: unknown): number {
  if (value === undefined) return 1
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1)
    throw new DomainError('ordinal', 'question.ordinal')
  return value
}

export function checkMeetingSeparation(environment: Environment, separation: Rational, extent: Rational): void {
  if (isCyclic(environment)) {
    if (separation.cmp(0) < 0 || separation.mul(2).cmp(extent) > 0)
      throw new DomainError('separation', 'question.separation')
  } else {
    if (separation.cmp(0) < 0) throw new DomainError('nonnegative', 'question.separation')
    if (!isLinearRoute(environment) && separation.cmp(0) !== 0) throw new DomainError('medium', 'question.separation')
  }
}
