import { statementDirection } from '../content/statementNodes'
import { fillExperimentCapacity } from '../domain/fillExperiments'
import { type Actor, type Scalar, type Stage, sameScalar } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { resolveQuantity, sceneUnits, unitConversion } from '../domain/units'
import type { TeachingDiagramProps } from './teachingDiagramTypes'

type Formula = Extract<Scalar, {op: string}>

function isFormula(value: Scalar, op: Formula['op']): value is Formula {
  return typeof value === 'object' && 'op' in value && value.op === op
}

function operands(left: Scalar, right: Scalar): [Scalar,Scalar][] {
  return [[left,right],[right,left]]
}

const inlet = (actor: Actor) => actor.glyph === 'inlet'
const timeStart = (stage: Stage) => stage.start.kind === 'time' && stage.start.minutes
const startsAtZero = (stage: Stage) => {
  const time = timeStart(stage)
  return typeof time === 'string' && q(time).cmp(0) === 0
}

function inletRates(actors: Actor[]) {
  return actors.length >= 2 && actors.length <= 3 && actors.every(actor => inlet(actor) && actor.stages.length === 1 && startsAtZero(actor.stages[0]))
    ? actors.map(actor => actor.stages[0].rate) : undefined
}

export interface TankTrial {
  active: number[]
  time: string
}

export interface TankDifference {
  less: number
  more: number
  difference: string
}

export interface TankTrials {
  actors: Actor[]
  volume?: string
  combinedVolume?: string
  rows: TankTrial[]
  difference?: TankDifference
}

function measuredAmountTime({lesson,premises}: TeachingDiagramProps, expression: Scalar) {
  if (!isFormula(expression,'div')) return
  const units = sceneUnits(lesson.scene)
  const volume = premises.quantity(expression.left,units.quantity)
  const time = premises.quantity(expression.right,units.time)
  return volume && time ? {amount:expression.left,volume,time} : undefined
}

/** For each actor, its authored rate is the common total less the measured
 * rate for the other two. Require the actual half-sum identity. */
function complementaryPairs(props: TeachingDiagramProps, rates: Scalar[]) {
  if (rates.length !== 3 || !rates.every(rate => isFormula(rate, 'sub'))) return
  const total = rates[0].left
  if (!rates.every(rate => sameScalar(rate.left,total)) ||
      !isFormula(total,'div') || !sameScalar(total.right,'2')) return
  const terms = (value: Scalar): Scalar[] => isFormula(value,'add') ? [...terms(value.left),...terms(value.right)] : [value]
  const totalTerms = terms(total.left)
  if (totalTerms.length !== 3 || !rates.every(rate => totalTerms.filter(term => sameScalar(term,rate.right)).length === 1)) return
  return rates.flatMap((rate,i) => {
    const sample = measuredAmountTime(props,rate.right)
    return sample ? [{...sample,active:rates.flatMap((_,j) => j === i ? [] : [j])}] : []
  })
}

function relatedPairs(props: TeachingDiagramProps, rates: Scalar[]) {
  if (rates.length !== 3) return
  const {lesson} = props
  const unit = sceneUnits(lesson.scene).rate
  const pairs = new Map<string,{active:number[]; amount:Scalar; volume:string; time:string}>()
  for (const relation of lesson.relations ?? []) {
    if (!unitConversion(relation.unit,unit)) continue
    for (const [pair,value] of operands(relation.left,relation.right)) {
      if (!isFormula(pair,'add')) continue
      const a = rates.findIndex(rate => sameScalar(pair.left,rate))
      const b = rates.findIndex(rate => sameScalar(pair.right,rate))
      if (a < 0 || b < 0 || a === b) continue
      const sample = measuredAmountTime(props,value)
      if (!sample) continue
      const active = [a,b].sort((first,second) => first-second)
      pairs.set(active.join(','),{active,...sample})
    }
  }
  return [...pairs.values()]
}

export function measuredTrials(props: TeachingDiagramProps): TankTrials | undefined {
  const {lesson,premises} = props
  const {actors,unit,extent} = lesson.scene
  const target = lesson.question.kind === 'stockTarget' ? lesson.question.target : extent
  const rates = inletRates(actors)
  if (!rates) return
  const solo = rates.flatMap((rate,i) => {
    const sample = measuredAmountTime(props,rate)
    return sample ? [{...sample,active:[i]}] : []
  })
  const pairs = relatedPairs(props,rates)
  const measuredPairs = pairs?.length === 3 ? pairs : complementaryPairs(props,rates)
  const measurements = solo.length === actors.length ? solo : measuredPairs
  if (!measurements || measurements.length !== rates.length) return
  const first = measurements[0]
  if (!measurements.every(data => sameScalar(data.amount,first.amount))) return
  const sameAmount = sameScalar(first.amount,target)
  const extentRef = sameScalar(target,extent) ? {kind:'scene',field:'extent'} as const : undefined
  const combinedVolume = sameAmount ? undefined : premises.quantity(target,unit,extentRef)
  if (!sameAmount && !combinedVolume) return
  return {
    actors,volume:first.volume,combinedVolume,
    rows:[...measurements.sort((a,b) => a.active[0]-b.active[0] || ((a.active[1] ?? 0)-(b.active[1] ?? 0))),
      {active:actors.map((_,i) => i),time:'?'}],
  }
}

function additiveGap(low: Scalar, high: Scalar) {
  if (isFormula(high,'add')) {
    const gap = operands(high.left,high.right).find(([base]) => sameScalar(base,low))?.[1]
    if (gap !== undefined) return gap
  }
  if (isFormula(low,'sub') && sameScalar(low.left,high)) return low.right
}

/** Identify a stated increase/decrease by the expressions for both runs, not
 * by labels or by the private sample ordering. */
function statedDifference(props: TeachingDiagramProps, values: [Scalar,Scalar], unit: string): TankDifference | undefined {
  const {lesson,premises} = props
  for (const more of [0,1] as const) {
    const less = more === 0 ? 1 : 0
    const high = values[more], low = values[less]
    const difference = (gap?: Scalar) => {
      const text = gap === undefined ? undefined : premises.quantity(gap,unit)
      if (text && gap !== undefined && statementDirection(lesson,gap,unit) === 1) return {less,more,difference:text}
    }
    const direct = difference(additiveGap(low,high))
    if (direct) return direct
    for (const relation of lesson.relations ?? []) {
      if (!unitConversion(relation.unit,unit)) continue
      for (const [left,right] of operands(relation.left,relation.right)) {
        const gap = isFormula(left,'sub') && sameScalar(left.left,high) && sameScalar(left.right,low) ? right
          : sameScalar(left,high) ? additiveGap(low,right) : sameScalar(left,low) ? additiveGap(right,high) : undefined
        const stated = difference(gap)
        if (stated) return stated
      }
    }
  }
}

interface TrialFill {
  label: string
  amount: string
}

export interface SeparateFills {
  runs: [TrialFill,TrialFill]
  sharedCapacity?: {kind:'equal-vessels'|'one-vessel';amount:string}
  rateGap?: TankDifference
  timeGap?: TankDifference
}

export function separateFills(props: TeachingDiagramProps): SeparateFills | undefined {
  const {lesson,premises} = props
  const {scene} = lesson
  const units = sceneUnits(scene)
  if (scene.actors.length === 2 && scene.independentStocks) {
    const [a,b] = scene.actors
    const capacityA = fillExperimentCapacity(a)
    const capacityB = fillExperimentCapacity(b)
    if (!capacityA || !capacityB || !a.stages[0] || !b.stages[0]) return
    const amountA = premises.quantity(capacityA,units.quantity)
    const amountB = premises.quantity(capacityB,units.quantity)
    if (!amountA || !amountB) return
    const rateA = a.stages[0].rate, rateB = b.stages[0].rate
    const durations: [Scalar,Scalar] = [
      {op:'div',left:capacityA,right:rateA}, {op:'div',left:capacityB,right:rateB},
    ]
    const finish = scene.actors.map(actor => actor.stages.at(-1)?.id)
    const comparison = lesson.eventFacts?.flatMap(fact => {
      if (fact.kind !== 'elapsed') return []
      const less = finish.indexOf(fact.fromStageId), more = finish.indexOf(fact.toStageId)
      if (more === less || more < 0 || less < 0) return []
      const difference = premises.quantity(fact.minutes,units.time,{kind:'eventFact',factId:fact.id})
      return difference && statementDirection(lesson,fact.minutes,units.time) === 1 ? [{less,more,difference}] : []
    })[0]
    const sharedCapacity = premises.catalogId === 'practice-flow-matching-cisterns' && sameScalar(capacityA,capacityB)
      ? {kind:'equal-vessels' as const,amount:amountA} : undefined
    return {runs:[{label:a.name,amount:amountA},{label:b.name,amount:amountB}],sharedCapacity,
      rateGap:statedDifference(props,[rateA,rateB],units.rate),
      timeGap:comparison ?? statedDifference(props,durations,units.time)}
  }

  // Some inverse problems show just the first trial on the simulation's
  // board. The two volume/rate quotients in the given difference identify
  // the separate trials on paper without inventing a second live pipe.
  const [actor] = scene.actors
  if (premises.catalogId !== 'fipi-mr2026-profile-10.4' || scene.actors.length !== 1 ||
      !inlet(actor) || actor.stages.length !== 2 || !startsAtZero(actor.stages[0])) return
  for (const relation of lesson.relations ?? []) {
    if (!unitConversion(relation.unit,units.time)) continue
    for (const [difference,value] of operands(relation.left,relation.right)) {
      if (!isFormula(difference,'sub') || !isFormula(difference.left,'div') || !isFormula(difference.right,'div')) continue
      const slow = difference.left, fast = difference.right
      if (!sameScalar(slow.left,fast.left) || !sameScalar(slow.right,actor.stages[0].rate)) continue
      const volume = premises.quantity(slow.left,units.quantity)
      const gap = premises.quantity(value,units.time)
      const rateGap = statedDifference(props,[slow.right,fast.right],units.rate)
      if (!volume || !gap || !rateGap || statementDirection(lesson,value,units.time) !== 1) continue
      return {runs:[{label:actor.name,amount:volume},{label:props.language === 'ru' ? 'Вторая труба' : 'Second pipe',amount:volume}],
        sharedCapacity:{kind:'one-vessel',amount:volume},rateGap,timeGap:{less:1,more:0,difference:gap}}
    }
  }
}

export function comparisonTrials(props: TeachingDiagramProps): TankTrials | undefined {
  const {lesson,premises} = props
  const comparison = lesson.workComparison
  if (!comparison) return
  const actors = comparison.actorIds.flatMap(id => lesson.scene.actors.find(actor => actor.id === id) ?? [])
  if (actors.length !== 2) return
  const rows = comparison.facts.flatMap(fact => {
    if (fact.kind !== 'completion' || !premises.has({kind:'workComparisonFact',factId:fact.id})) return []
    return [{active:fact.run === 'together' ? [0,1] : [fact.run === 'first' ? 0 : 1],
      time:premises.quantity(fact.value,fact.unit,{kind:'workComparisonFact',factId:fact.id}) ?? ''}]
  }).filter(row => row.time)
  const fact = comparison.facts.find(fact => fact.kind === 'difference' &&
    premises.has({kind:'workComparisonFact',factId:fact.id}))
  const difference = fact && fact.kind === 'difference' && premises.quantity(fact.value,fact.unit,{kind:'workComparisonFact',factId:fact.id})
  const more = fact?.kind === 'difference' && fact.longer === 'second' ? 1 : 0
  if (!rows.length) return
  const requested = comparison.questionRun === 'together' ? [0,1] : [comparison.questionRun === 'first' ? 0 : 1]
  if (!rows.some(row => row.active.join(',') === requested.join(','))) rows.push({active:requested,time:'?'})
  const volume = lesson.question.kind === 'stockTarget'
    ? premises.quantity(lesson.question.target,lesson.scene.unit,{kind:'workComparisonSetup'}) : undefined
  return {actors,rows,volume,difference:difference ? {less:1-more,more,difference} : undefined}
}

export function inverseTrials(props: TeachingDiagramProps): TankTrials | undefined {
  const {lesson,premises} = props
  const {actors, extent, unit} = lesson.scene
  const rates = inletRates(actors)
  if (rates?.length !== 2) return
  const [first,second] = rates.map(rate => isFormula(rate,'div') && sameScalar(rate.left,extent) ? rate.right : undefined)
  if (first === undefined || second === undefined) return
  const times: [Scalar,Scalar] = [first,second]
  const a: Scalar = {op:'div',left:'1',right:first}
  const b: Scalar = {op:'div',left:'1',right:second}
  const byActor = times.flatMap((time,i) => {
    const label = premises.quantity(time,'min')
    return label ? [{active:[i],time:label}] : []
  })
  const volume = premises.quantity(extent,unit,{kind:'scene',field:'extent'})
  const difference = statedDifference(props,times,'min')
  for (const relation of lesson.relations ?? []) {
    if (!unitConversion(relation.unit,'1/min')) continue
    for (const [given,comparison] of operands(relation.left,relation.right)) {
      const sum = isFormula(comparison,'add') && operands(comparison.left,comparison.right)
        .some(([left,right]) => sameScalar(left,a) && sameScalar(right,b))
      const missing = isFormula(comparison,'sub') && operands(a,b)
        .some(([asked,solo]) => sameScalar(given,asked) && sameScalar(comparison.right,solo))
      const combined = sum ? given : missing && isFormula(comparison,'sub') ? comparison.left : undefined
      if (combined === undefined || !isFormula(combined,'div') || !sameScalar(combined.left,'1')) continue
      const together = premises.quantity(combined.right,'min')
      if (!together || !volume || (!byActor.length && !difference)) continue
      return {actors,rows:[...times.map((_,i) => byActor.find(row => row.active[0] === i) ?? {active:[i],time:'?'}),
        {active:[0,1],time:together}],volume,difference}
    }
  }
}

export interface TankFlowLabel {actorId: string; name: string; rate: string; direction: -1 | 1}
export interface TankPhase {
  flows: TankFlowLabel[]
  time?: string
}

export function tankPhases({lesson,premises}: TeachingDiagramProps): TankPhase[] | undefined {
  const {scene} = lesson
  if (scene.independentStocks || !scene.actors.length || scene.actors.length > 3 ||
      !scene.actors.every(actor => (inlet(actor) || actor.glyph === 'outlet') && actor.stages.length > 0)) return
  const units = sceneUnits(scene)
  const switches = new Map<string,{time:Rational; label:string}>()
  const rules = scene.actors.map(actor => ({
    actor,
    stages:actor.stages.map(stage => {
      const scalar = timeStart(stage)
      if (scalar === false) return
      const zero = startsAtZero(stage)
      const label = zero ? undefined : premises.quantity(scalar,units.time,{kind:'stage',actorId:actor.id,stageId:stage.id,field:'start'})
      const declared = zero ? q(0) : label && statementDirection(lesson,scalar,units.time) === 1
        ? resolveQuantity(scalar,lesson.parameters,units.time) : undefined
      if (!declared) return
      if (label) switches.set(declared.toString(),{time:declared,label})
      const rate = premises.quantity(stage.rate,units.rate,{kind:'stage',actorId:actor.id,stageId:stage.id,field:'rate'},true)
      const sign = statementDirection(lesson,stage.rate,units.rate)
      if (sign === 0 && typeof stage.rate === 'string') return {time:declared}
      if (!rate || (sign !== 1 && sign !== -1)) return
      return {time:declared,flow:{actorId:actor.id,name:actor.name,rate,direction:sign} satisfies TankFlowLabel}
    }),
  }))
  if (switches.size > 2 || rules.some(({stages}) => stages.some(stage => !stage))) return
  const times = [{time:q(0),label:undefined},...Array.from(switches.values()).sort((a,b) => a.time.cmp(b.time))]
  return times.map(({time,label}) => ({time:label,flows:rules.flatMap(({stages}) => {
    const stage = stages.filter(candidate => candidate && candidate.time.cmp(time) <= 0).at(-1)
    return stage?.flow ? [stage.flow] : []
  })}))
}
