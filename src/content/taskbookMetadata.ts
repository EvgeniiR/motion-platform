import type { Environment, Lesson } from '../domain/model'
import { requiredLessonDocumentVersion, type LessonDocument } from '../library/storage'
import type { LinkedStatement, StatementNode } from './statementNodes'
import { problemById } from './taskbook/rows'
import familyRecords from './taskbook/families.json'
export { bankProblems } from './taskbook/bank'

const families = new Map(familyRecords.map(family => [family.id, family]))

export function taskbookMetadataFor(lessonId: string) {
  const problem = problemById.get(lessonId)
  if (!problem) return
  const family = families.get(problem.family)!
  return {
    family:family.title, source:family.sources[0], sources:family.sources,
    attribution:'Авторская задача для подготовки к ЕГЭ',
    difficulty:problem.level === 'basic' ? 'Базовый' : 'Профильный',
  } as const
}

export interface BankProblem {
  id: string
  title: string
  url: string
  level: string
  family: string
  environment: Environment
  publisher: string
  official: boolean
  relatedLessonId?: string
}

/** Use the same portable references as a teacher-composed condition. */
function boundStatement(template: string): LinkedStatement {
  const nodes: StatementNode[] = []
  for (const part of template.split(/(\{[\w-]+\})/u)) {
    if (!part) continue
    const id = 'problem-' + (nodes.length + 1)
    if (part[0] === '{') {
      const key = part.slice(1,-1)
      nodes.push({id, kind:'reference', reference:key === 'question' ? {kind:'question'}
        : key === 'setup' ? {kind:'workComparisonSetup'}
        : key.startsWith('fact-') ? {kind:'workComparisonFact', factId:key.slice(5)}
        : {kind:'parameter', paramId:key, field:'value'}})
    } else nodes.push({id, kind:'text', text:part})
  }
  return {version:1, nodes}
}

export function builtinDocument(lesson: Lesson): LessonDocument {
  const problem = problemById.get(lesson.id)
  const statement = problem && boundStatement(problem.statementTemplate)
  const doc: LessonDocument = {version:2, lesson, notes:[], ...(statement && {statement})}
  doc.version = requiredLessonDocumentVersion(doc)
  return doc
}
