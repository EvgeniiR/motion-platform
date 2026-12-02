import { q, type Rational } from './rational'
import type { ActorArtwork, LandmarkArtwork, SettingArtwork } from './sceneArtwork'

export const environments = ['road', 'rail', 'river', 'lake', 'ring', 'clock', 'work', 'tank'] as const
export type Environment = typeof environments[number]
export const workTimeUnits = ['min', 'h', 'd'] as const
export type WorkTimeUnit = typeof workTimeUnits[number]
const periods = {
  minute: {unit: 'min', minutes: 1},
  hour: {unit: 'h', minutes: 60},
  day: {unit: 'd', minutes: 1440},
} as const
export const glyphs = ['cyclist', 'car', 'train', 'boat', 'raft', 'runner', 'hourHand', 'minuteHand', 'inlet', 'outlet', 'worker', 'marker'] as const
export type Glyph = typeof glyphs[number]
export const vesselStyles = ['barge', 'ship'] as const
export type VesselStyle = typeof vesselStyles[number]
export const landmarkAppearances = ['pier', 'station', 'sign'] as const
export type LandmarkAppearance = typeof landmarkAppearances[number]
export type Scalar = string | {param: string} | {op: 'add'|'sub'|'mul'|'div'; left: Scalar; right: Scalar}
export interface ParameterDomain {
  /** Requires a whole number in the authored unit. */
  integer?: true
  min?: string
  max?: string
  minExclusive?: boolean
  maxExclusive?: boolean
}
export interface Parameter {
  id: string
  label: string
  value: string
  unit: string
  given: boolean
  role?: 'duration'
  domain?: ParameterDomain
}
export interface Relation {
  /** An optional classroom caption for this equality. */
  label?: string
  id: string
  left: Scalar
  right: Scalar
  unit: string
}
export interface Landmark {
  id: string
  label: string
  at: Scalar
  /** A bridge entrance can locate an observation independently of the far end. */
  role?: 'bridgeStart' | 'bridgeEnd'
  appearance?: LandmarkAppearance
  artwork?: LandmarkArtwork
}
export type Trigger =
  | {kind: 'time'; minutes: Scalar}
  | {kind: 'afterPrevious'; minutes: Scalar}
  | {kind: 'reaches'; actorId: string; markId: string}
  | {kind: 'distance'; actorId: string; distance: Scalar}
export type GraphQuantity = 'position' | 'distance'
export interface GraphSegment {
  quantity: GraphQuantity
  from: string
  to: string
  endMinutes: string
  /** Coordinate direction on an increasing path segment. */
  direction?: 1 | -1
}
export interface Stage {id: string; start: Trigger; rate: Scalar; docked?: boolean; graph?: GraphSegment; artwork?: ActorArtwork}
export interface Actor {
  id: string
  name: string
  glyph: Glyph
  artwork?: ActorArtwork
  vessel?: VesselStyle
  color: string
  initial: Scalar
  /** Participants in the same named trial share a physical route and clock. */
  trialId?: string
  /** A separate river experiment has its own signed current. */
  current?: Scalar
  length?: Scalar
  stages: Stage[]
}
export function vesselStyle(actor: Actor): VesselStyle | undefined {
  return actor.glyph === 'boat' ? actor.vessel : undefined
}
export interface Scene {
  environment: Environment
  artwork?: SettingArtwork
  repeatRoute?: {stopMarkId:string; returnMinutes:Scalar}
  unit: string
  period: keyof typeof periods
  extent: Scalar
  duration: string
  landmarks: Landmark[]
  actors: Actor[]
  current?: Scalar
  /** Stop all contributors when a single finite order reaches extent. */
  finiteWork?: true
  independentStocks?: true
  initialStock?: Scalar
}
export type Question =
  | {kind: 'speedProfile'; actorId: string}
  | {kind: 'graphSpeed'; actorId: string; stageId: string}
  | ({kind: 'averageSpeed'; actorId: string; fromMinutes: Scalar} & ({toMinutes: Scalar} | {toStageId: string}))
  | {kind: 'arrival'; actorId: string; markId: string; afterMinutes: Scalar; ordinal?: number; answerQuantity?: 'cycle'}
  | {kind: 'distance'; actorId: string; minutes: Scalar}
  | {kind: 'separation'; firstId: string; secondId: string; minutes: Scalar}
  | {kind: 'trainPassage'; actorId: string; entryMarkId: string; exitMarkId: string}
  | {kind: 'parameter'; paramId: string}
  | {kind: 'custom'; text: string}
  | {kind: 'catch'; firstId: string; secondId: string; afterStageId: string; answerQuantity?: 'position'}
  | {kind: 'stockTarget'; target: Scalar; answerUnit?: WorkTimeUnit}
  | {kind: 'position'; actorId: string; minutes: Scalar}
  | {kind: 'firstCoincidence'; firstId: string; secondId: string; afterMinutes: Scalar; ordinal?: number; separation?: Scalar}
export interface Observation {
  id: string
  quantity: {kind: 'position' | 'distance' | 'leftEnd'; actorId: string} | {kind: 'stock'}
  minutes: string
  value: string
}
export type EventFact =
  | {id: string; kind: 'elapsed'; fromStageId: string; toStageId: string; minutes: Scalar}
  | {id: string; kind: 'distanceAtStage'; stageId: string; actorId: string; distance: Scalar}
export const workRuns = ['first', 'second', 'together'] as const
export type WorkRun = typeof workRuns[number]
export type SoloRun = Exclude<WorkRun, 'together'>
export type WorkComparisonFact = {id: string; value: string; unit: WorkTimeUnit} & (
  | {kind: 'completion'; run: WorkRun}
  | {kind: 'difference'; longer: SoloRun}
)
export interface WorkComparison {
  actorIds: [string, string]
  questionRun: WorkRun
  facts: WorkComparisonFact[]
}
export interface Lesson {
  workComparison?: WorkComparison
  id: string
  title: string
  parameters: Parameter[]
  scene: Scene
  question: Question
  eventFacts?: EventFact[]
  observations?: Observation[]
  relations?: Relation[]
}

/**
 * Physical bounds are part of the parameter's meaning. Keep an empty
 * intersection explicit so a solver can diagnose contradictory premises.
 */
export function parameterDomain(parameter: Pick<Parameter, 'role' | 'domain'>): ParameterDomain | undefined {
  const {role, domain} = parameter
  if (role !== 'duration' || (domain?.min !== undefined && q(domain.min).cmp(0) >= 0)) return domain
  return {...domain, min: '0', minExclusive: false}
}

/** Tighten an integer interval to inclusive whole endpoints, exactly. */
export function integralBounds(domain: ParameterDomain): ParameterDomain {
  if (!domain.integer) return domain
  const {min, max, minExclusive, maxExclusive} = domain
  const low = min === undefined ? undefined : q(min)
  const high = max === undefined ? undefined : q(max)
  return {
    integer:true,
    ...(low && {min:String(low.floor() + (low.denominator !== 1n || minExclusive ? 1n : 0n))}),
    ...(high && {max:String(high.floor() - (high.denominator === 1n && maxExclusive ? 1n : 0n))}),
  }
}

/** Bounds and candidate are expressed in the original authored parameter unit. */
export function containsParameterValue(domain: ParameterDomain | undefined, value: Rational): boolean {
  if (domain?.integer && value.denominator !== 1n) return false
  if (domain?.min !== undefined) {
    const comparison = value.cmp(domain.min)
    if (comparison < 0 || (comparison === 0 && domain.minExclusive)) return false
  }
  if (domain?.max !== undefined) {
    const comparison = value.cmp(domain.max)
    if (comparison > 0 || (comparison === 0 && domain.maxExclusive)) return false
  }
  return true
}

export function sameScalar(a: Scalar, b: Scalar): boolean {
  if (typeof a === 'string' || typeof b === 'string')
    return typeof a === 'string' && typeof b === 'string' && q(a).cmp(b) === 0
  if ('param' in a || 'param' in b) return 'param' in a && 'param' in b && a.param === b.param
  return a.op === b.op && sameScalar(a.left, b.left) && sameScalar(a.right, b.right)
}

export function parameterIds(value: Scalar): string[] {
  const ids = new Set<string>()
  function visit(scalar: Scalar) {
    if (typeof scalar === 'string') return
    if ('param' in scalar) ids.add(scalar.param)
    else {
      visit(scalar.left)
      visit(scalar.right)
    }
  }
  visit(value)
  return [...ids]
}

export function resolveScalar(value: Scalar, parameters: readonly Parameter[]): Rational {
  if (typeof value === 'string') return q(value)
  if ('param' in value) {
    const parameter = parameters.find(p => p.id === value.param)
    if (!parameter) throw new Error('Unknown parameter: ' + value.param)
    return q(parameter.value)
  }
  return resolveScalar(value.left, parameters)[value.op](resolveScalar(value.right, parameters))
}
export function isCyclic(environment: Environment): boolean {
  return environment === 'ring' || environment === 'clock'
}
export function isAccumulation(environment: Environment): boolean {
  return environment === 'work' || environment === 'tank'
}
export function isLinearRoute(environment: Environment): boolean {
  return !isCyclic(environment) && !isAccumulation(environment)
}
export function minutesPerPeriod(period: Scene['period']) {
  return periods[period].minutes
}
export function periodTimeUnit(period: Scene['period']): WorkTimeUnit {
  return periods[period].unit
}
export function riverCurrent(scene: Pick<Scene, 'current'>, actor: Pick<Actor, 'current'>): Scalar {
  return actor.current ?? scene.current ?? '0'
}
export function shoreRate(environment: Environment, rate: Rational, current: Rational, docked = false): Rational {
  if (docked) return q(0)
  return environment === 'river' ? rate.add(current) : rate
}
