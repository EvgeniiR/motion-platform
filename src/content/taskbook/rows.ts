import { practice } from './practice'
import type { TaskRow } from './builder'

export interface PracticeProblem extends TaskRow {
  level: 'basic' | 'profile'
  statementTemplate: string
}

export const practiceProblems: readonly PracticeProblem[] = practice
export const problemById = new Map(practiceProblems.map(problem => [problem.id, problem]))
