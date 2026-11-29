import type { Environment, Lesson } from '../domain/model'
import { requiredLessonDocumentVersion, type LessonDocument } from '../library/storage'
import { boundStatement, builtinTemplate } from './builtinStatement'
import { tr } from '../i18n/messages'
import { bankEnglish } from './taskbook/bank.en'
import { familyEnglish } from './taskbook/practice.en'
import { classroomCopyEnglish, classroomCopyRussian } from './taskbook/classroomCopy'
import { additionalEnglish } from './taskbook/classroom.en'
import { problemById } from './taskbook/rows'
import familyRecords from './taskbook/families.json'
import { bankProblems as publisherProblems } from './taskbook/bank'
import { fipiExamples } from './taskbook/fipi'

import { additionalCaseById, additionalCases } from './taskbook/additionalCases'

const families = new Map(familyRecords.map(family => [family.id, family]))

const sourceExamples = new Map(fipiExamples.map(example => [example.id, example]))
const relatedBySource = new Map(additionalCases.flatMap(example => example.sourceIds.map(id => [id, example.id] as const)))
export function difficultyLabel(level: string): string {
  if (level === 'Базовый') return tr(level, 'Basic')
  if (level === 'Профильный') return tr(level, 'Advanced')
  if (level === 'Сложный') return tr(level, 'Challenging')
  return level
}

export interface CatalogBankProblem extends BankProblem {
  familyKey: string
  publisherKey: string
}

export const bankProblems: readonly CatalogBankProblem[] = publisherProblems.map(row => ({
  ...row,
  familyKey:row.family,
  publisherKey:row.publisher,
  get title() { return tr(row.title, bankEnglish[row.id].title) },
  get family() { return tr(row.family, bankEnglish[row.id].family) },
  get publisher() { return tr(row.publisher, row.official ? 'FIPI' : 'Reshu EGE') },
  get level() { return difficultyLabel(row.level) },
  ...(sourceExamples.has(row.id) && {exactLessonId:row.id}),
  ...(relatedBySource.has(row.id) && {relatedLessonId:relatedBySource.get(row.id)}),
}))
const bankById = new Map(bankProblems.map(row => [row.id, row]))

export function taskbookMetadataFor(lessonId: string) {
  if (sourceExamples.has(lessonId)) {
    const item = bankById.get(lessonId)!
    const source = {url:item.url, label:item.publisher + ' · ' + (item.title.split(' · ').at(-1) ?? item.title)}
    return {origin:'source-model', family:item.family, setting:item.environment, source, sources:[source],
      attribution:tr('Модель задачи ФИПИ с исходными данными', 'FIPI problem model with the published givens'),
      difficulty:publisherProblems.find(row => row.id === lessonId)!.level === 'Базовый' ? 'Базовый' : 'Профильный'} as const
  }
  const extra = additionalCaseById.get(lessonId)
  const problem = problemById.get(lessonId) ?? extra
  if (!problem) return
  const family = families.get(problem.family)
  const sources = extra ? extra.sourceIds.map(id => {
    const item = bankById.get(id)!
    return {url:item.url, label:tr('Задача того же типа', 'Same type of problem') + ' · ' + item.publisher + ' · ' + item.title}
  }) : family!.sources.map(source => ({...source, label:tr(source.label, source.label
    .replace('Задача того же типа', 'Same type of problem')
    .replace('Задача на близкую тему', 'Related problem')
    .replace('Решу ЕГЭ', 'Reshu EGE')
    .replace('ФИПИ пример', 'FIPI example'))}))
  const setting: BankSetting | undefined = lessonId === 'sea-cargo-overtaking' ? 'sea' : undefined
  return {
    origin:'authored', setting, family:extra ? tr(classroomCopyRussian[extra.id]?.family ?? extra.family, classroomCopyEnglish[extra.id]?.family ?? additionalEnglish[extra.id].family) : tr(family!.title, familyEnglish[family!.id]), source:sources[0], sources,
    attribution:tr('Авторская задача для подготовки к ЕГЭ', 'Original EGE exam practice problem'),
    difficulty:problem.level === 'basic' ? 'Базовый' : 'Профильный',
  } as const
}

export type BankSetting = Environment | 'sea' | 'sea-air'

export interface BankProblem {
  id: string
  title: string
  url: string
  level: string
  family: string
  environment?: BankSetting
  publisher: string
  official: boolean
  relatedLessonId?: string
  exactLessonId?: string
}

export function builtinDocument(lesson: Lesson): LessonDocument {
  const template = builtinTemplate(lesson.id)
  const statement = template && boundStatement(template)
  const doc: LessonDocument = {version:2, lesson, notes:[], ...(statement && {statement})}
  doc.version = requiredLessonDocumentVersion(doc)
  return doc
}
