import { withoutSceneArtwork } from '../domain/sceneArtwork'
import { legacyExercises } from '../content/exercises/legacy'
import { builtinDocument } from '../content/taskbookMetadata'
import { readLessonLink } from '../app/lessonLinks'
import type { Lesson } from '../domain/model'
import { requiredLessonDocumentVersion, sameLessonDocument, type LessonDocument } from './storage'

export type BuiltinLink = { kind: 'found'; lesson: Lesson } | { kind: 'invalid' }

export function parseBuiltinLink(url: URL, catalog: readonly Lesson[]): BuiltinLink | undefined {
  const link = readLessonLink(url)
  if (link?.kind !== 'lesson') return undefined
  if (!link.value) return {kind:'invalid'}
  const lesson = catalog.find(lesson => lesson.id === link.value || legacyExercises.get(lesson.id)?.slug === link.value)
  return lesson ? {kind:'found', lesson} : {kind:'invalid'}
}

export function isOriginalBuiltin(doc: LessonDocument, catalog: readonly Lesson[]): boolean {
  const lesson = catalog.find(lesson => lesson.id === doc.lesson.id)
  return !!lesson && !doc.notes.length && doc.statementOverride === undefined &&
    sameLessonDocument(doc, builtinDocument(lesson))
}

/** A catalogue condition is verified only while its saved scene and full condition match.
 * The teacher can name the lesson independently. */
export function isOriginalBuiltinCondition(doc: Pick<LessonDocument,'lesson'|'statement'|'statementOverride'>,
  catalog: readonly Lesson[]): boolean {
  const lesson = catalog.find(item => item.id === doc.lesson.id)
  if (!lesson || doc.statementOverride !== undefined) return false
  const original = builtinDocument(withoutSceneArtwork(lesson))
  const candidate = {...original, lesson:{...withoutSceneArtwork(doc.lesson),title:lesson.title}, statement:doc.statement}
  candidate.version = requiredLessonDocumentVersion(candidate)
  return sameLessonDocument(candidate, original)
}
