import { DomainError } from '../domain/errors'
import { Contradiction, Unproved, type Problem, type Solution } from './facts'
import { compareMeetingPlans } from './meetingPlans'
import { nativeRoadProof } from './nativeRoadProof'
import { roadJourneyProof } from './roadJourneyProof'
import { roadContactProof } from './roadContactProof'
import { roadEncounterProof } from './roadEncounterProof'
import { roadTimeProof } from './roadTimeProof'
import { equalRailTrips } from './equalRailTrips'
import { railPassageProof } from './railPassageProof'
import { ringMeetingProof } from './ringMeetingProof'
import { ringRaceProof } from './ringRaceProof'
import { workshopArithmetic } from './workshopArithmetic'
import { waterProof } from './waterProof'
import { driftReturnProof } from './driftReturnProof'
import { stoppedVoyageProof } from './stoppedVoyageProof'
import { riverTimeDifferenceProof } from './riverTimeDifferenceProof'
import { separateOrderRatesProof } from './separateOrderRatesProof'
import { brakingProof } from './brakingProof'
import { pairedContributions } from './pairedContributions'
import { unitJumpEndpointProof } from './unitJumpEndpoint'

/** Select a classroom derivation only after the full solver has verified the original
 * equalities, domains and physical process. Optional recognition cannot change its verdict. */
export function shortProof(problem:Problem, result:Solution): Solution {
  if (result.status !== 'solved') return result
  try {
    const jumpEndpoints = unitJumpEndpointProof(problem,result)
    if (jumpEndpoints) return {...result,steps:jumpEndpoints}
    const braking = brakingProof(problem,result)
    if (braking) return {...result,...braking}
    const travel = roadJourneyProof(problem,result) ?? roadEncounterProof(problem,result) ?? roadContactProof(problem,result) ?? roadTimeProof(problem,result) ?? nativeRoadProof(problem,result)
    if (travel) return {...result,steps:travel}
    const rail = railPassageProof(problem,result)
    if (rail) return {...result,...rail}
    const trips = equalRailTrips(problem,result)
    if (trips) return {...result,steps:trips}
    if (problem.scene.environment === 'ring') {
      const steps = ringMeetingProof(problem,result) ?? ringRaceProof(problem,result)
      return steps ? {...result,steps} : result
    }
    const voyage = driftReturnProof(problem,result) ?? stoppedVoyageProof(problem,result) ?? riverTimeDifferenceProof(problem,result)
    if (voyage) return {...result,...voyage}
    const water = waterProof(problem,result)
    if (water) return {...result,steps:water}
    const workshop = workshopArithmetic(problem,result)
    if (workshop) return {...result,...workshop}
    const orders = separateOrderRatesProof(problem,result)
    if (orders) return {...result,...orders}
    const pairs = pairedContributions(problem,result)
    if (pairs) return {...result,...pairs}
    const plans = compareMeetingPlans(problem)
    return plans ? {...result,...plans} : result
  } catch (error) {
    if (error instanceof Unproved || error instanceof Contradiction || error instanceof DomainError || error instanceof RangeError) return result
    throw error
  }
}
