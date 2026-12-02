import { q, type Rational } from '../domain/rational'

import type { Solution } from './facts'
import type { EncounterParameterEvidence } from './encounterParameter'
import type { minutesPerPeriod, WorkRun, WorkTimeUnit } from '../domain/model'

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
export function proofMoments(result: Solution): ProofMoment[] {
  const moments = new Map<string, ProofMoment>()
  const key = (moment: ProofMoment) => (moment.workRun ?? '') + '/' + q(moment.minutes).toString()
  for (const {moment} of result.steps) {
    if (moment && !moments.has(key(moment))) moments.set(key(moment), moment)
  }
  for (const {model} of result.steps) {
    if (!model?.timelineCues) continue
    for (const row of model.rows) {
      if (row.moment && !moments.has(key(row.moment))) moments.set(key(row.moment), row.moment)
    }
  }
  if (result.moment) moments.set(key(result.moment), result.moment)
  return [...moments.values()]
}

export function separationMoment(time: Rational, caption: string, {firstId, secondId}: ParticipantPair, signed: Rational): ProofMoment {
  return {
    minutes: time.toString(), caption,
    ...(signed.cmp(0) !== 0 && {separation:{firstId, secondId, distance:signed.abs().toString()}}),
  }
}

export interface ProofRow {
  /** An observed change in active work or flow at this stage boundary. */
  caption?: string
  minutes: string
  values: string[]
  reason: 'start' | 'stage' | 'pursuit' | 'after' | 'meeting' | 'bound' | 'answer'
}

export interface ProofSeries {
  name: string
  subject?: string
  /** Signed through-water and current components of the final shore velocity, per scene period. */
  water?: {stillRate: string; current: string}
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

interface MeetingProof {
  /** Name of a disclosed landmark at x = 0, when there is one. */
  coordinateOrigin?: string
  rateUnit: string
  period: ReturnType<typeof minutesPerPeriod>
  after: string
  /** Calculation of a departure or turn tied to another event in the problem. */
  stageReasons?: string[]
  series: [ProofSeries, ProofSeries]
  /** Optional next point on the proved lines, used only to draw past an intersection. */
  continuation?: {minutes: string; values: [string, string]}
}

export type PiecewiseEvidence = PiecewiseProof & (
  | (MeetingProof & {kind: 'catch'; answerQuantity?: 'position'})
  | (MeetingProof & {kind: 'meeting'; ordinal: number})
  | {kind: 'stock'; trialCaption?: string; water?: boolean; rateUnit?:string; timeUnit?: WorkTimeUnit; answerUnit?:WorkTimeUnit; target: string; series: [ProofSeries]}
)

export interface TrainEvidence {
  kind: 'trainPassage'
  unit: string
  direction: 1 | -1
  length: string
  entryName: string
  exitName: string
  entryLevel: string
  exitLevel: string
  /** The geometric right endpoint and its signed velocity at each change through clearance. */
  segments: { minutes: string; right: string; perMinute: string; speedReading?: string }[]
  origin: 'scene' | 'entry'
  coordinateOrigin?: string
  entry: string
  exit: string
  elapsed: string
  entryMoment: ProofMoment
  exitMoment: ProofMoment
  /** Endpoint values always run left to right, including when the train reverses. */
  rows: { minutes: string; values: [string, string]; reason: 'entry' | 'stage' | 'exit' }[]
}

export interface RouteEvidence {
  /** Numerical construction of the rows and segments from the stage premises, with the final reading. */
  construction?: string[]
  kind: 'route'
  quantity: 'position' | 'landmarkOffset' | 'path' | 'separation' | 'averageSpeed'
  participants?: ParticipantPair
  unit: string
  name: string
  target?: string
  /** Signed stage velocities used to construct a position graph from the givens. */
  positionLaw?: {period:ReturnType<typeof minutesPerPeriod>; rateUnit:string; stages:{minutes:string; initial:string; rate:string}[]}
  /** Consecutive rows are joined by straight segments in the proved quantity. */
  rows: {minutes: string; value: string; caption: string; givenPosition?:true; calculatedStart?:true}[]
}

export interface GraphSpeedEvidence {
  kind: 'graphSpeed'
  name: string
  unit: string
  quantity: 'position' | 'distance'
  from: {minutes: string; value: string}
  to: {minutes: string; value: string}
  speed: string
  rateUnit: string
  period: ReturnType<typeof minutesPerPeriod>
}

export interface VelocityAreaEvidence {
  kind: 'velocityArea'
  name: string
  quantity: 'distance' | 'averageSpeed'
  speedUnit: string
  distanceUnit: string
  /** Graph ordinates stay signed. Each piece lies on one side of the time axis. */
  segments: {fromMinutes: string; toMinutes: string; fromVelocity: string; toVelocity: string; distance: string}[]
}

export type MethodEvidence = PiecewiseEvidence | TrainEvidence | RouteEvidence | GraphSpeedEvidence | EncounterParameterEvidence | VelocityAreaEvidence

export function proofRow(minutes: Rational, values: Rational[], reason: ProofRow['reason']): ProofRow {
  return {minutes: minutes.toString(), values: values.map(value => value.toString()), reason}
}

/** A display-only continuation may end at different future stage changes even
 * when every branch has proved the same trajectories through the answer. */
export function commonEvidence(figures: (MethodEvidence | undefined)[]): MethodEvidence | undefined {
  const first = figures[0]
  if (!first) return
  const matches = (values: (MethodEvidence | undefined)[]) => {
    const signature = JSON.stringify(values[0])
    return values.every(value => JSON.stringify(value) === signature)
  }
  if (matches(figures)) return first
  if (first.kind !== 'catch' && first.kind !== 'meeting') return
  const toAnswer = figures.map(figure => {
    if (figure?.kind !== first.kind) return
    const {continuation, ...throughAnswer} = figure
    return throughAnswer
  })
  if (matches(toAnswer)) return toAnswer[0]
}
