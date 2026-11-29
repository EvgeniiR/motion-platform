import type { Environment, Lesson } from '../domain/model'
import { requiredLessonDocumentVersion, type LessonDocument } from '../library/storage'
import type { LinkedStatement, StatementNode, StatementReference } from './statementNodes'
import { problemById } from './taskbook/rows'
import familyRecords from './taskbook/families.json'
import { bankProblems as publisherProblems } from './taskbook/bank'
import { fipiExamples } from './taskbook/fipi'

import { additionalCaseById, additionalCases } from './taskbook/additionalCases'

const families = new Map(familyRecords.map(family => [family.id, family]))

const sourceExamples = new Map(fipiExamples.map(example => [example.id, example]))
const relatedBySource = new Map(additionalCases.flatMap(example => example.sourceIds.map(id => [id, example.id] as const)))
export const bankProblems: readonly BankProblem[] = publisherProblems.map(row => ({
  ...row,
  ...(sourceExamples.has(row.id) && {exactLessonId:row.id}),
  ...(relatedBySource.has(row.id) && {relatedLessonId:relatedBySource.get(row.id)}),
}))
const bankById = new Map(bankProblems.map(row => [row.id, row]))

export function taskbookMetadataFor(lessonId: string) {
  if (sourceExamples.has(lessonId)) {
    const item = bankById.get(lessonId)!
    const source = {url:item.url, label:item.publisher + ' · ' + (item.title.split(' · ').at(-1) ?? item.title)}
    return {origin:'source-model', family:item.family, source, sources:[source],
      attribution:'Интерактивная модель задачи ФИПИ с исходными данными',
      difficulty:item.level === 'Базовый' ? 'Базовый' : 'Профильный'} as const
  }
  const extra = additionalCaseById.get(lessonId)
  const problem = problemById.get(lessonId) ?? extra
  if (!problem) return
  const family = families.get(problem.family)
  const sources = extra ? extra.sourceIds.map(id => {
    const item = bankById.get(id)!
    return {url:item.url, label:'Задача того же типа · ' + item.publisher + ' · ' + item.title}
  }) : family!.sources
  return {
    origin:'authored', family:extra?.family ?? family!.title, source:sources[0], sources,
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
  exactLessonId?: string
}

function templateReference(key: string): StatementReference {
  if (key === 'question') return {kind:'question'}
  if (key === 'setup') return {kind:'workComparisonSetup'}
  if (key.startsWith('fact-')) return {kind:'workComparisonFact', factId:key.slice(5)}
  if (key.startsWith('integer-')) return {kind:'parameter', paramId:key.slice(8), field:'integer'}
  return {kind:'parameter', paramId:key, field:'value'}
}

/** Use the same portable references as a teacher-composed condition. */
function boundStatement(template: string): LinkedStatement {
  const nodes: StatementNode[] = []
  for (const part of template.split(/(\{[\w-]+\})/u)) {
    if (!part) continue
    const id = 'problem-' + (nodes.length + 1)
    if (part[0] === '{') {
      const key = part.slice(1,-1)
      nodes.push({id, kind:'reference', reference:templateReference(key)})
    } else nodes.push({id, kind:'text', text:part})
  }
  return {version:1, nodes}
}

export function builtinDocument(lesson: Lesson): LessonDocument {
  const record = problemById.get(lesson.id) ?? additionalCaseById.get(lesson.id) ?? sourceExamples.get(lesson.id)
  const statement = record && boundStatement(record.statementTemplate)
  const doc: LessonDocument = {version:2, lesson, notes:[], ...(statement && {statement})}
  doc.version = requiredLessonDocumentVersion(doc)
  return doc
}
