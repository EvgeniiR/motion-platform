import { withPreviousWorkUnitWording } from '../domain/unitRegistry'

type BilingualWording = [ru: string, en: string]

let previous = false

export function usesPreviousStatementWording(): boolean {
  return previous
}

export function statementWording(previousWording: BilingualWording, currentWording: BilingualWording): BilingualWording {
  return previous ? previousWording : currentWording
}

/** Match old linked conditions during synchronous variant checks. Leave the stored nodes and the visible wording alone. */
export function withPreviousStatementWording<T>(render: () => T): T {
  const before = previous
  previous = true
  try { return withPreviousWorkUnitWording(render) } finally { previous = before }
}
