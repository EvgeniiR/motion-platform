import type { Lesson } from '../domain/model'
import { generateStatement, generateStatementQuestion } from './statement'
import { resolveStatementAtom, type LinkedStatement, type ResolvedReference, type StatementReference } from './statementNodes'

export * from './statementNodes'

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

export function resolveStatementReference(lesson: Lesson, ref: StatementReference): ResolvedReference {
  return ref.kind === 'question'
    ? { text: generateStatementQuestion(lesson), status: 'resolved' }
    : resolveStatementAtom(lesson, ref)
}

export function resolveStatement(source: StatementSource): ResolvedStatement {
  if (source.statement) {
    let missing = 0
    let unknown = 0
    const text = source.statement.nodes.map((node) => {
      if (node.kind === 'text') return node.text
      const ref = resolveStatementReference(source.lesson, node.reference)
      if (ref.status === 'missing') missing++
      if (ref.status === 'unknown') unknown++
      return ref.text
    }).join('')
    return { text, mode: 'linked', missing, unknown }
  }

  if (source.statementOverride !== undefined) {
    return { text: source.statementOverride, mode: 'plain', missing: 0, unknown: 0 }
  }
  return { text: generateStatement(source.lesson), mode: 'automatic', missing: 0, unknown: 0 }
}
