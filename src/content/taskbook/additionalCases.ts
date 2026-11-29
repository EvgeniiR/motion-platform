import { waterScenarios } from './waterScenarios'
import { authoredLoopScenarios } from './loopScenarios'
import { flowCases } from './flowCases'
import { workRelationCases } from './workRelations'
import { routeCases } from './arrivalCases'
import { encounterCases } from './encounterCases'
import { linearRelationsCases } from './linearRelations'
import type { AuthoredCase } from './authoredCase'

export const additionalCases: readonly AuthoredCase[] = [
  ...linearRelationsCases, ...encounterCases, ...routeCases, ...workRelationCases,
  ...flowCases, ...authoredLoopScenarios, ...waterScenarios,
]
export const additionalCaseById = new Map(additionalCases.map(example => [example.id, example]))
