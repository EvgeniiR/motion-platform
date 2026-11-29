import { routeCases } from './arrivalCases'
import { encounterCases } from './encounterCases'
import { linearRelationsCases } from './linearRelations'
import type { AuthoredCase } from './authoredCase'

export const additionalCases: readonly AuthoredCase[] = [...linearRelationsCases, ...encounterCases, ...routeCases]
export const additionalCaseById = new Map(additionalCases.map(example => [example.id, example]))
