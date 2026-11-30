import type { Actor, Environment, Glyph, Landmark, Lesson, Parameter, Scalar } from '../../domain/model'
import { resolveQuantity } from '../../domain/units'
import { actor, stage, time } from '../taskbook/builder'
import type { MathTopicId } from '../catalogTopics'

type Pair = [string, string]
export type Quantity = [unit: string, russian: string, english: string]
interface RingArcDistance {
  from: string
  to: string
  paramId: string
}
export interface ShortestRingDistancesEvidence {
  kind: 'shortest-ring-distances'
  /** The first loop landmark to the station outside the loop. */
  fourthStation: RingArcDistance
  /** Shortest distances in order around a closed walk through the three other stations. */
  loop: [RingArcDistance, RingArcDistance, RingArcDistance]
}
export interface MixedTransportReturnEvidence {
  kind: 'mixed-transport-return'
  outward: 'yacht'
  return: 'airplane'
}
type StatementEvidence = 'speed-profile-graph' | ShortestRingDistancesEvidence | MixedTransportReturnEvidence

export interface DerivationModelTable {
  title: Pair
  rowHeading?: Pair
  columns: Pair[]
  rows: {label: Pair; values: Pair[]; total?: boolean}[]
  followup?: Pair
}

interface Derivation {
  /** Intermediate quantities in dependency order. */
  calculations: Record<string, [expression: string, unit: string]>
  answer: string
  /** The explanation uses the stated order of events only in this range. */
  positive?: string[]
  integers?: string[]
  /** Interpolate a quantity by name in prose or table cells, adding ! to omit its unit. */
  steps: [title: Pair, body: Pair, model?: DerivationModelTable][]
}

interface CompiledDerivation {
  calculations: [id: string, expression: Scalar, unit: string][]
  answer: string
  positive?: string[]
  integers?: string[]
  steps: Derivation['steps']
}

export interface Exercise {
  id: string
  title: string
  englishTitle: string
  family: string
  englishFamily: string
  level: 'Базовый' | 'Профильный'
  setting?: Environment | 'sea' | 'sea-air'
  statement: Pair
  topics: MathTopicId[]
  labels: Record<string, string>
  answer: string
  lesson: Lesson
  statementEvidence?: StatementEvidence
  derivation?: CompiledDerivation
}

export interface Run {
  name: Pair
  glyph: Glyph
  start?: string
  capacity?: string
  length?: string
  stages: [at: string, rate: string, motion?: 'docked'][]
  separate?: boolean
}
export interface Model {
  givens: Record<string, Quantity>
  ask: Quantity
  statement: Pair
  topics: MathTopicId[]
  equations: [left: string, right: string, unit: string][]
  derivation?: Derivation
  illustration?: Record<string, [Quantity, string]>
  definitions?: Record<string, string>
  environment: Environment
  unit: string
  period?: 'hour' | 'minute'
  extent: string
  duration: string
  current?: string
  landmarks?: {id: string; name: Pair; at: string; appearance?: Landmark['appearance']}[]
  runs: Run[]
  separateStocks?: boolean
  statementEvidence?: StatementEvidence
}

export interface Entry {
  id: string
  title: Pair
  category: Pair
  level: 'Базовый' | 'Профильный'
  setting?: Exercise['setting']
  values: Record<string, string>
  answer: string
}

// Compile the four arithmetic operations in the authored models to the same
// scalar trees used by the editor, solver, file format and simulation.
function expression(source: string, symbols: Map<string, Scalar>): Scalar {
  const tokens = source.match(/[a-zA-Z][a-zA-Z0-9]*|\d+(?:\.\d+)?|[^\s]/g) ?? []
  let cursor = 0
  function atom(): Scalar {
    const token = tokens[cursor++]
    if (token === '-') return {op:'sub', left:'0', right:atom()}
    if (token === '(') {
      const nested = sum()
      if (tokens[cursor++] !== ')') throw Error('Missing closing parenthesis in ' + source)
      return nested
    }
    if (token && /^\d/.test(token)) return token
    const value = symbols.get(token)
    if (!value) throw Error('Unknown quantity ' + token + ' in ' + source)
    return value
  }
  function product(): Scalar {
    let value = atom()
    while (tokens[cursor] === '*' || tokens[cursor] === '/') {
      const op = tokens[cursor++] === '*' ? 'mul' : 'div'
      value = {op,left:value,right:atom()}
    }
    return value
  }
  function sum(): Scalar {
    let value = product()
    while (tokens[cursor] === '+' || tokens[cursor] === '-') {
      const op = tokens[cursor++] === '+' ? 'add' : 'sub'
      value = {op,left:value,right:product()}
    }
    return value
  }
  const result = sum()
  if (cursor !== tokens.length) throw Error('Invalid expression ' + source)
  return result
}

function compileDerivation(derivation: Derivation, model: Model): CompiledDerivation {
  const symbols = new Map<string, Scalar>(Object.keys(model.givens).map(id => [id, {param:id}]))
  const calculations: CompiledDerivation['calculations'] = []
  for (const [id, [formula, unit]] of Object.entries(derivation.calculations)) {
    if (symbols.has(id)) throw Error('Duplicate proof quantity ' + id)
    calculations.push([id, expression(formula, symbols), unit])
    symbols.set(id, {param:id})
  }
  if (!Object.hasOwn(derivation.calculations, derivation.answer)) {
    throw Error('The proof must calculate its answer')
  }
  for (const id of [...(derivation.positive ?? []), ...(derivation.integers ?? [])]) {
    if (!symbols.has(id)) throw Error('Unknown proof quantity ' + id)
  }
  return {...derivation, calculations}
}

export function buildExercise(model: Model, entry: Entry): Exercise {
  const parameters: Parameter[] = []
  const labels: Record<string,string> = {}
  const symbols = new Map<string,Scalar>()
  function quantity(id: string, [unit, label, english]: Quantity, value: string, given: boolean) {
    if (value === undefined) throw Error('Missing ' + id + ' in ' + entry.id)
    parameters.push({id, label, unit, given, value, ...(!given && {domain:{min:'0',minExclusive:true}})})
    labels[label] = english
    symbols.set(id,{param:id})
  }
  for (const [id,field] of Object.entries(model.givens)) quantity(id,field,entry.values[id],true)
  for (const [id,[field,value]] of Object.entries(model.illustration ?? {})) quantity(id,field,value,false)
  quantity('x',model.ask,entry.answer,false)
  const read = (s: string) => expression(s,symbols)
  for (const [name,formula] of Object.entries(model.definitions ?? {})) symbols.set(name,read(formula))
  const actors = model.runs.map((run,i): Actor => {
    labels[run.name[0]] = run.name[1]
    const id = 'actor-' + (i + 1)
    const participant = actor(id,run.name[0],run.glyph,read(run.start ?? '0'),
      run.stages.map(([at,rate,motion],j) => ({
        ...stage(id + '-stage-' + (j+1),time(read(at)),read(rate)),
        ...(motion === 'docked' && {docked:true}),
      })))
    participant.color = ['#116b64','#b7583b','#65589b'][i % 3]
    if (run.capacity) participant.stages.at(-1)!.start = {kind:'distance',actorId:id,distance:read(run.capacity)}
    if (run.length) participant.length = read(run.length)
    if (run.separate) participant.trialId = run.name[0]
    return participant
  })
  const landmarks = (model.landmarks ?? []).map(({id, name:[label,english], at, appearance}): Landmark => {
    labels[label] = english
    return {id,label,at:read(at),appearance}
  })
  const lesson: Lesson = {id:entry.id,title:entry.title[0],parameters,
    question:{kind:'parameter',paramId:'x'},
    relations:model.equations.map(([left,right,unit],i) => ({id:'equation-'+(i+1),left:read(left),right:read(right),unit})),
    scene:{environment:model.environment,unit:model.unit,period:model.period ?? 'hour',
      extent:read(model.extent),duration:resolveQuantity(read(model.duration),parameters,'min').toString(),actors,landmarks,
      ...(model.current && {current:read(model.current)}),
      ...(['tank','work'].includes(model.environment) && {initialStock:'0'}),
      ...(model.separateStocks && {independentStocks:true})}}
  return {id:entry.id,title:entry.title[0],englishTitle:entry.title[1],family:entry.category[0],englishFamily:entry.category[1],
    level:entry.level,setting:entry.setting,topics:model.topics,statement:model.statement,labels,answer:entry.answer,lesson,
    ...(model.statementEvidence && {statementEvidence:model.statementEvidence}),
    ...(model.derivation && {derivation:compileDerivation(model.derivation, model)})}
}
