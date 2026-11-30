import type { Actor, Lesson, Parameter, Scalar, Stage } from '../domain/model'
import type { Rational } from '../domain/rational'
import type { sceneUnits } from '../domain/units'
import { tr } from '../i18n/messages'
import type { StatementAtom, StatementReference, StatementForm } from './statementNodes'

interface AtomPart {
  reference: StatementReference
  text: string
  form?: StatementForm
}

type Part = string | AtomPart
export type Phrase = string | Part[]

export function parts(value: Phrase): Part[] {
  return typeof value === 'string' ? [value] : value
}

export function text(value: Phrase): string {
  return parts(value).map(part => typeof part === 'string' ? part : part.text).join('')
}

export function phrase(template: TemplateStringsArray, ...values: Phrase[]): Part[] {
  const result: Part[] = []
  for (let index = 0; index < template.length; index++) {
    result.push(template[index])
    if (index < values.length) result.push(...parts(values[index]))
  }
  return result
}

/** Place typed references in the order required by each language. Only the
 * message template is scanned; an author's text can contain any characters. */
export function localPhrase(ru: string, en: string, ...values: Phrase[]): Part[] {
  const template = tr(ru, en)
  const result: Part[] = []
  let end = 0
  for (const slot of template.matchAll(/\{\{(\d+)\}\}/g)) {
    result.push(template.slice(end, slot.index), ...parts(values[Number(slot[1])]))
    end = slot.index + slot[0].length
  }
  result.push(template.slice(end))
  return result
}

export function join(phrases: Phrase[], separator: string): Part[] {
  const result: Part[] = []
  for (const value of phrases) {
    if (!text(value)) continue
    if (result.length) result.push(separator)
    result.push(...parts(value))
  }
  return result
}

export function line(value: Phrase): Phrase {
  return text(value).endsWith('.') ? value : phrase`${value}.`
}

export interface StoryContext {
  lesson: Lesson
  units: ReturnType<typeof sceneUnits>
  bind(reference: StatementAtom, original?: string, form?: StatementForm): Phrase
  amount(value: Scalar, unit: string, absolute?: boolean, reference?: StatementAtom): Phrase
  known(value: Scalar, unit: string): Rational | undefined
  equals(first: Scalar, second: Scalar, unit: string): boolean
  domainText(parameter: Parameter): Phrase
  actorName(subject: Actor): Phrase
  stageRate(subject: Actor, stage: Stage, absolute?: boolean): Phrase
}

export interface StatementStory {
  facts: Phrase[]
  question?: Phrase
  includesRunSetup?: boolean
  includesObservations?: boolean
  includesEventFacts?: boolean
  includesRelations?: boolean
  includesBounds?: boolean
}
