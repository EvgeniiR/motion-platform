import type { Environment, Lesson } from '../domain/model'
import { requiredLessonDocumentVersion, type LessonDocument } from '../library/storage'
import { boundStatement, builtinTemplate } from './builtinStatement'
import { tr } from '../i18n/messages'
import { familyEnglish } from './taskbook/practice.en'
import { classroomCopyEnglish, classroomCopyRussian } from './taskbook/classroomCopy'
import { additionalEnglish } from './taskbook/classroom.en'
import { problemById } from './taskbook/rows'
import familyRecords from './taskbook/families.json'
import { exerciseById } from './exercises'
import { legacyExercises } from './exercises/legacy'
import { additionalCaseById } from './taskbook/additionalCases'

const families = new Map(familyRecords.map(family => [family.id, family]))

export function difficultyLabel(level: string): string {
  if (level === 'Базовый') return tr(level, 'Basic')
  if (level === 'Профильный') return tr(level, 'Advanced')
  if (level === 'Сложный') return tr(level, 'Challenging')
  return level
}

export type BankSetting = Environment | 'sea' | 'sea-air'

export function taskbookMetadataFor(lessonId: string) {
  const exercise = exerciseById.get(lessonId)
  if (exercise) return {family:tr(exercise.family,exercise.englishFamily), setting:exercise.setting, difficulty:exercise.level}
  const legacy = legacyExercises.get(lessonId)
  if (legacy) return {family:tr(...legacy.family), setting:legacy.setting, difficulty:legacy.level,
    alternativeTitle:tr(...legacy.title)}
  const extra = additionalCaseById.get(lessonId)
  const problem = problemById.get(lessonId) ?? extra
  if (!problem) return
  const family = families.get(problem.family)
  const setting: BankSetting | undefined = lessonId === 'sea-cargo-overtaking' ? 'sea' : undefined
  return {setting, family:extra ? tr(classroomCopyRussian[extra.id]?.family ?? extra.family, classroomCopyEnglish[extra.id]?.family ?? additionalEnglish[extra.id].family) : tr(family!.title, familyEnglish[family!.id]),
    difficulty:problem.level === 'basic' ? 'Базовый' : 'Профильный'} as const
}

export function builtinDocument(lesson: Lesson): LessonDocument {
  const template = builtinTemplate(lesson.id)
  const statement = template && boundStatement(template)
  const doc: LessonDocument = {version:2, lesson, notes:[], ...(statement && {statement})}
  doc.version = requiredLessonDocumentVersion(doc)
  return doc
}
