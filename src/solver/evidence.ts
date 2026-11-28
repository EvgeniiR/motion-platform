import type { Rational } from '../domain/rational'

export interface ProofRow {
  minutes: string
  values: string[]
  reason: 'start' | 'stage' | 'pursuit' | 'bound' | 'answer'
}

export interface ProofSeries {
  name: string
  /** Coordinate or stock at the beginning of the final linear segment. */
  intercept: string
  perMinute: string
}

interface PiecewiseProof {
  unit: string
  rows: ProofRow[]
  /** The origin for the final segment's equations, in minutes from the beginning. */
  segmentStart: string
}

export type MethodEvidence = PiecewiseProof & (
  | {kind: 'catch'; after: string; series: [ProofSeries, ProofSeries]}
  | {kind: 'stock'; target: string; series: [ProofSeries]}
)

export function proofRow(minutes: Rational, values: Rational[], reason: ProofRow['reason']): ProofRow {
  return {minutes: minutes.toString(), values: values.map(value => value.toString()), reason}
}
