import type { Actor, Glyph, Lesson, Parameter, ParameterDomain, Question, Relation, Scalar, Scene, Stage, Trigger } from '../../domain/model'

export type GivenValue = string | number | boolean | (string | number)[]
export interface TaskRow {
  id: string
  title: string
  family: string
  question: string
  givens: Record<string, GivenValue>
  answer: { value: string; unit: string }
  trials?: Record<string, string | number>
  actors?: Record<string, string>
  participants?: string[]
  glyph?: Glyph
}

type Operation = Extract<Scalar, {op: string}>['op']
const operation = (op: Operation) => (left: Scalar, right: Scalar): Scalar => ({op, left, right})
export const add = operation('add')
export const sub = operation('sub')
export const mul = operation('mul')
export const div = operation('div')
export const neg = (value: Scalar): Scalar => sub('0', value)
export const time = (minutes: Scalar = '0'): Trigger => ({kind:'time', minutes})
export const after = (minutes: Scalar): Trigger => ({kind:'afterPrevious', minutes})
export const reaches = (actorId: string, markId: string): Trigger => ({kind:'reaches', actorId, markId})
export const stage = (id: string, start: Trigger, rate: Scalar): Stage => ({id, start, rate})

export function actor(id: string, name: string, glyph: Glyph, initial: Scalar, stages: Stage[]): Actor {
  return {id, name, glyph, initial, stages, color:'#116b64'}
}

/** Create editable quantities once. Expressions and the composed statement reference those same IDs. */
export class SceneBuilder {
  readonly parameters: Parameter[] = []
  readonly relations: Relation[] = []
  constructor(readonly row: TaskRow) {}

  given(key: string, label: string, unit: string): Scalar {
    const value = this.row.givens[key]
    if (typeof value !== 'string' && typeof value !== 'number') throw new Error('Expected numeric given ' + key)
    return this.known(key, label, value, unit)
  }

  known(id: string, label: string, value: string | number, unit: string): Scalar {
    this.parameters.push({id, label, value:String(value), unit, given:true})
    return {param:id}
  }

  unknown(id: string, label: string, trial: string | number, unit: string, domain: ParameterDomain = {min:'0', minExclusive:true}): Scalar {
    this.parameters.push({id, label, value:String(this.row.trials?.[id] ?? trial), unit, given:false, domain})
    return {param:id}
  }

  eq(left: Scalar, right: Scalar, unit: string, label?: string): void {
    this.relations.push({id:'equation-' + (this.relations.length + 1), left, right, unit, ...(label && {label})})
  }

  lesson(scene: Scene, question: Question): Lesson {
    const colors = ['#116b64', '#b7583b', '#65589b']
    scene.actors.forEach((participant, i) => {participant.color = colors[i % colors.length]})
    return {id:this.row.id, title:this.row.title, scene, question, parameters:this.parameters,
      ...(this.relations.length ? {relations:this.relations} : {})}
  }
}
