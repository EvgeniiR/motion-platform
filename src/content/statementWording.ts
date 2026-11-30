import { withPreviousWorkUnitWording } from '../domain/unitRegistry'

type BilingualWording = [ru: string, en: string]
export const statementEditions = ['current', 'sceneComparisons', 'sceneStories', 'beforeSceneStories', 'classroom', 'released', 'original'] as const
export type StatementEdition = typeof statementEditions[number]

let edition: StatementEdition = 'current'

export function usesPreviousStatementWording(): boolean {
  return edition === 'original'
}

export function usesCurrentStatementWording(): boolean {
  return edition === 'classroom' || usesRevisedStatementWording()
}

export function usesRevisedStatementWording(): boolean {
  return edition === 'beforeSceneStories' || usesSceneStoryWording()
}

export function usesSceneStoryWording(): boolean {
  return edition === 'sceneStories' || usesExpandedSceneStoryWording()
}

export function usesExpandedSceneStoryWording(): boolean {
  return edition === 'sceneComparisons' || usesWorkAndRouteStoryWording()
}

export function usesWorkAndRouteStoryWording(): boolean {
  return edition === 'current'
}

export function statementWording(previousWording: BilingualWording, currentWording: BilingualWording): BilingualWording {
  return usesPreviousStatementWording() ? previousWording : currentWording
}

export function withStatementEdition<T>(next: StatementEdition, render: () => T): T {
  const before = edition
  edition = next
  try { return next === 'original' ? withPreviousWorkUnitWording(render) : render() } finally { edition = before }
}

/** Render the original generator during synchronous verification of old linked conditions. */
export function withPreviousStatementWording<T>(render: () => T): T {
  return withStatementEdition('original', render)
}

/** Render the released classroom edition during synchronous verification of saved conditions. */
export function withReleasedStatementWording<T>(render: () => T): T {
  return withStatementEdition('released', render)
}

/** Recheck linked conditions stored before the latest classroom text revision. */
export function withClassroomStatementWording<T>(render: () => T): T {
  return withStatementEdition('classroom', render)
}

/** Recheck linked conditions stored before the scene story templates were expanded. */
export function withPreSceneStoryWording<T>(render: () => T): T {
  return withStatementEdition('beforeSceneStories', render)
}

/** Recheck linked conditions written with the first set of scene stories. */
export function withFirstSceneStoryWording<T>(render: () => T): T {
  return withStatementEdition('sceneStories', render)
}
