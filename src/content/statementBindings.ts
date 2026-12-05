import { displayDocument, displayLesson } from './builtinLocale'
import type { Lesson } from '../domain/model'
import { generateStatement, generateStatementQuestion } from './statement'
import { resolveStatementAtom, statementReferenceOptions as referenceOptions, type LinkedStatement, type ResolvedReference, type StatementReference, type StatementForm } from './statementNodes'

export * from './statementNodes'

export function statementReferenceOptions(lesson: Lesson) {
  return referenceOptions(displayLesson(lesson))
}

export interface StatementSource {
  lesson: Lesson
  statementOverride?: string
  statement?: LinkedStatement
}

export interface ResolvedStatement {
  text: string
  mode: 'automatic' | 'plain' | 'linked'
  missing: number
  unknown: number
}

function resolveReference(lesson: Lesson, ref: StatementReference, form?: StatementForm): ResolvedReference {
  return ref.kind === 'question'
    ? { text: generateStatementQuestion(lesson), status: 'resolved' }
    : resolveStatementAtom(lesson, ref, form)
}

export function resolveStatementReference(lesson: Lesson, ref: StatementReference, form?: StatementForm): ResolvedReference {
  return resolveReference(displayLesson(lesson), ref, form)
}

export function losesStatementLink(source: StatementSource, next: Lesson): boolean {
  if (!source.statement) return false
  const current = displayDocument(source)
  const revised = displayLesson(next)
  return current.statement?.nodes.some(node => node.kind === 'reference' &&
    resolveReference(revised, node.reference, node.form).status === 'missing' &&
    resolveReference(current.lesson, node.reference, node.form).status !== 'missing') ?? false
}

export function resolveStatement(input: StatementSource): ResolvedStatement {
  if (!input.statement) {
    if (input.statementOverride !== undefined) {
      return { text: input.statementOverride, mode: 'plain', missing: 0, unknown: 0 }
    }
    return { text: generateStatement(input.lesson), mode: 'automatic', missing: 0, unknown: 0 }
  }

  const source = displayDocument({...input, statement:input.statement})
  let missing = 0
  let unknown = 0
  const text = source.statement.nodes.map((node) => {
    if (node.kind === 'text') return node.text
    const ref = resolveReference(source.lesson, node.reference, node.form)
    if (ref.status === 'missing') missing++
    if (ref.status === 'unknown') unknown++
    return ref.text
  }).join('')
  return { text, mode: 'linked', missing, unknown }
}
