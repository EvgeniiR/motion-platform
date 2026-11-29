import type { Rational } from '../domain/rational'

import type { WorkRun } from '../domain/model'

export interface ParticipantPair {firstId: string; secondId: string}

export interface ProofMoment {
  /** Absolute difference of the named actors' position coordinates, in scene units. */
  separation?: ParticipantPair & {distance: string}
  workRun?: WorkRun
  minutes: string
  caption: string
  markId?: string
}

export function separationMoment(time: Rational, caption: string, {firstId, secondId}: ParticipantPair, signed: Rational): ProofMoment {
  return {
    minutes: time.toString(), caption,
    ...(signed.cmp(0) !== 0 && {separation:{firstId, secondId, distance:signed.abs().toString()}}),
  }
}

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

export type PiecewiseEvidence = PiecewiseProof & (
  | {kind: 'catch'; after: string; series: [ProofSeries, ProofSeries]}
  | {kind: 'stock'; target: string; series: [ProofSeries]}
)

export interface TrainEvidence {
  kind: 'trainPassage'
  unit: string
  direction: 1 | -1
  origin: 'scene' | 'entry'
  entry: string
  exit: string
  elapsed: string
  entryMoment: ProofMoment
  exitMoment: ProofMoment
  /** Endpoint values always run left to right, including when the train reverses. */
  rows: { minutes: string; values: [string, string]; reason: 'entry' | 'stage' | 'exit' }[]
}

export interface RouteEvidence {
  kind: 'route'
  quantity: 'landmarkOffset' | 'path' | 'separation' | 'averageSpeed'
  participants?: ParticipantPair
  unit: string
  name: string
  target?: string
  /** Consecutive rows are joined by straight segments in the proved quantity. */
  rows: {minutes: string; value: string; caption: string}[]
}

export type MethodEvidence = PiecewiseEvidence | TrainEvidence | RouteEvidence

export function proofRow(minutes: Rational, values: Rational[], reason: ProofRow['reason']): ProofRow {
  return {minutes: minutes.toString(), values: values.map(value => value.toString()), reason}
}
