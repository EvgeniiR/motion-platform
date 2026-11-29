import type { Lesson } from '../../domain/model'
import type { MathTopicId } from '../catalogTopics'

/** An independently worded teaching example. */
export interface AuthoredCase {
  id: string
  title: string
  family: string
  level: 'basic' | 'profile'
  topics: readonly MathTopicId[]
  statementTemplate: string
  build(): Lesson
  expected: {value:string; unit:string}
}
