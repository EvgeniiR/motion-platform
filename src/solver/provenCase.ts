import {minutesPerPeriod, type Scalar} from '../domain/model'
import {normalizeScalar, sceneUnits, unitConversion} from '../domain/units'
import {DomainError} from '../domain/errors'
import {workerWithRate} from '../domain/workRate'
import {reader, unitName, Unproved, type CaseBinding, type CaseCheck, type Problem, type ProvenCase} from './facts'
import {expressionText} from './notation'

function soloTimes(problem: Problem, side: Scalar, unit: string): CaseCheck['soloTimes'] {
  const minutes = unitConversion(unit, 'min')
  if (!minutes || problem.scene.environment !== 'work' || typeof side === 'string' || !('op' in side) || side.op !== 'add') return []
  const read = reader(problem)
  return [side.left, side.right].flatMap(term => {
    if (typeof term === 'string' || !('op' in term) || term.op !== 'div') return []
    const actor = workerWithRate(problem.scene, term.right)
    if (!actor) return []
    try {
      const amount = read(term.left, problem.scene.unit).exact()
      const rate = read(term.right, sceneUnits(problem.scene).rate).exact()
      const duration = read(term, unit).exact()
      // Bare numeric operands may inherit a unit from their enclosing equation.
      // Attribute a duration only when the actor actually does that amount in that time.
      const period = minutesPerPeriod(problem.scene.period)
      if (amount.cmp(0) < 0 || rate.cmp(0) <= 0 || duration.mul(minutes).mul(rate).cmp(amount.mul(period)) !== 0) return []
      return [{actorId:actor.id, amount:amount.toString(), duration:duration.toString(), unit}]
    } catch (error) {
      if (error instanceof Unproved || error instanceof DomainError) return []
      throw error
    }
  })
}

/** Only identities determined by these exact bindings enter a case. The
 * admissible sample that established existence is never used for the checks. */
export function provenCase(problem: Problem, bindings: CaseBinding[], label: string): ProvenCase {
  const read = reader(problem)
  const checks: CaseCheck[] = []
  for (const relation of problem.relations ?? []) {
    const {unit} = relation
    try {
      if (read(relation.left, unit).exact().cmp(read(relation.right, unit).exact()) !== 0) continue
      const show = (side: Scalar) => expressionText(normalizeScalar(side,problem.parameters,unit),problem)
      const suffix = unit && unit !== '1' ? ' ' + unitName(unit) : ''
      const equation = show(relation.left) + ' = ' + show(relation.right) + suffix
      checks.push({relationId:relation.id, equation, soloTimes:[...soloTimes(problem,relation.left,unit), ...soloTimes(problem,relation.right,unit)]})
    } catch (error) {
      if (!(error instanceof Unproved)) throw error
    }
  }
  return {bindings,label,checks}
}
