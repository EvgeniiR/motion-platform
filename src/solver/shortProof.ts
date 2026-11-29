import { DomainError } from '../domain/errors'
import { Contradiction, Unproved, type Problem, type Solution } from './facts'
import { compareMeetingPlans } from './meetingPlans'
import { roadContactProof } from './roadContactProof'
import { roadEncounterProof } from './roadEncounterProof'
import { roadTimeProof } from './roadTimeProof'
import { pairedContributions } from './pairedContributions'

/** Select a classroom derivation only after the full solver has verified the original
 * equalities, domains and physical process. Optional recognition cannot change its verdict. */
export function shortProof(problem:Problem, result:Solution): Solution {
  if (result.status !== 'solved') return result
  try {
    const travel = roadEncounterProof(problem,result) ?? roadContactProof(problem,result) ?? roadTimeProof(problem,result)
    if (travel) return {...result,steps:travel}
    const steps = pairedContributions(problem,result) ?? compareMeetingPlans(problem)
    return steps ? {...result,steps,equationSteps:result.steps} : result
  } catch (error) {
    if (error instanceof Unproved || error instanceof Contradiction || error instanceof DomainError || error instanceof RangeError) return result
    throw error
  }
}
