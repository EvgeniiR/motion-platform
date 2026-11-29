import type { MethodEvidence } from '../solver/evidence'

/** A row table needs proved readings. A graph can also be given by its
 * endpoints or constructed directly from the givens of an inverse problem. */
export function proofMethodAvailability(evidence:MethodEvidence | undefined) {
  if (!evidence) return {table:false, graph:false}
  switch (evidence.kind) {
    case 'catch':
    case 'meeting':
    case 'stock':
    case 'route':
    case 'trainPassage':
      return {table:true, graph:evidence.rows.length > 1}
    default:
      return {table:false, graph:true}
  }
}
