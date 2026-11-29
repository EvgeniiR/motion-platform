import { q, type Rational } from '../domain/rational'

import type { Solution } from './facts'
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

/** A result can refer to the same instant in several steps. The final cue carries
 * the definitive caption and scene annotation for its run at that instant. */
export function proofMoments(result: Solution, throughStep?: number): ProofMoment[] {
  const moments = new Map<string, ProofMoment>()
  const key = (moment: ProofMoment) => (moment.workRun ?? '') + '/' + q(moment.minutes).toString()
  const steps = throughStep === undefined ? result.steps : result.steps.slice(0, throughStep + 1)
  for (const {moment} of steps) {
    if (moment && !moments.has(key(moment))) moments.set(key(moment), moment)
  }
  if (throughStep === undefined && result.moment) moments.set(key(result.moment), result.moment)
  return [...moments.values()]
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
