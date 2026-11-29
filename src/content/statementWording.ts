import { withPreviousWorkUnitWording } from '../domain/unitRegistry'

type BilingualWording = [ru: string, en: string]
export type StatementEdition = 'original' | 'released' | 'classroom' | 'current'

let edition: StatementEdition = 'current'

export function usesPreviousStatementWording(): boolean {
  return edition === 'original'
}

export function usesCurrentStatementWording(): boolean {
  return edition === 'classroom' || edition === 'current'
}

export function usesRevisedStatementWording(): boolean {
  return edition === 'current'
}

export function statementWording(previousWording: BilingualWording, currentWording: BilingualWording): BilingualWording {
  return usesPreviousStatementWording() ? previousWording : currentWording
}

function withEdition<T>(next: StatementEdition, render: () => T): T {
  const before = edition
  edition = next
  try { return render() } finally { edition = before }
}

/** Render the original generator during synchronous verification of old linked conditions. */
export function withPreviousStatementWording<T>(render: () => T): T {
  return withEdition('original', () => withPreviousWorkUnitWording(render))
}

/** Render the released classroom edition during synchronous verification of saved conditions. */
export function withReleasedStatementWording<T>(render: () => T): T {
  return withEdition('released', render)
}

/** Recheck linked conditions stored before the latest classroom text revision. */
export function withClassroomStatementWording<T>(render: () => T): T {
  return withEdition('classroom', render)
}
