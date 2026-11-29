import type { Lesson, Observation } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { DomainError } from '../domain/errors'
import { sceneUnits } from '../domain/units'
import { project, reader, Unproved, type Linear } from '../solver/facts'
import { premises, type Premises } from '../solver/intervals'

/** Identify directly stated differences before solving any equality. Keeping all
 * parameters symbolic here distinguishes a named given from a coincident number. */
export function relativeSource(lesson: Lesson, referenceId: string) {
  const {scene} = lesson
  const units = sceneUnits(scene)
  const problem = project(lesson)
  const read = reader({...problem, parameters:problem.parameters.map(p => ({...p, value:undefined}))})
  const given = reader(problem)
  function direct(expression: () => Linear, unit: string, namedOnly = false): Rational | undefined {
    try {
      const value = expression()
      if (!value.terms.size) return namedOnly ? undefined : value.constant
      if (value.terms.size !== 1 || value.constant.cmp(0) !== 0) return
      const [id] = value.terms.keys()
      const parameter = problem.parameters.find(p => p.id === id)
      if (!parameter?.value) return
      const source = read({param:id},unit)
      const sign = !value.minus(source).terms.size ? 1 : !value.plus(source).terms.size ? -1 : undefined
      if (sign) return given({param:id},unit).constant.mul(sign)
    } catch (error) {
      if (!(error instanceof Unproved || error instanceof DomainError)) throw error
    }
  }
  const reference = scene.actors.find(actor => actor.id === referenceId)!
  const initial = new Map(scene.actors.map(actor => [actor.id, actor === reference ? q(0) :
    direct(() => read(actor.initial,units.quantity).minus(read(reference.initial,units.quantity)), units.quantity)]))
  const points:Observation[] = scene.actors.flatMap((actor,index) => {
    const value = initial.get(actor.id)
    return value ? [{id:'relative-initial-'+index, quantity:{kind:'position',actorId:actor.id}, minutes:'0',value:value.toString()}] : []
  })
  let trace: Premises | undefined
  try { trace = premises(problem) } catch (error) { if (!(error instanceof Unproved || error instanceof DomainError)) throw error }
  const stages = trace?.intervals.map(interval => {
    function command(id:string) {
      const motion = interval.actors.get(id)!
      return motion.actor.stages[motion.next-1]
    }
    const base = command(referenceId)
    const rates = new Map(scene.actors.map(actor => {
      const stage = command(actor.id)
      const rate = actor === reference ? q(0) : !stage?.graph && !base?.graph
        ? direct(() => read(stage?.rate ?? '0',units.rate).minus(read(base?.rate ?? '0',units.rate)),units.rate) : undefined
      return [actor.id,rate]
    }))
    return {start:interval.start, rates}
  })
  stages?.reverse()
  const needsDisclosure = points.length !== scene.actors.length || !stages || stages.some(stage =>
    stage.start.cmp(scene.duration) <= 0 && [...stage.rates.values()].some(rate => rate === undefined))
  let openingClearance: Rational | undefined
  if (scene.environment === 'lake' && scene.actors.length === 2 && scene.actors.every(a => a.length && a.glyph === 'boat')) {
    for (const [index,front] of scene.actors.entries()) {
      const back = scene.actors[1-index]
      const clearance = direct(() => read(front.initial,units.quantity).minus(read(front.length!,units.quantity))
        .minus(read(back.initial,units.quantity)),units.quantity,true)
      if (clearance && clearance.cmp(0) >= 0) openingClearance = clearance
    }
  }
  return {needsDisclosure, points, openingClearance, initial,
    rate(id:string, at:Rational) {
      if (id === referenceId) return q(0)
      return stages?.find(stage => stage.start.cmp(at) <= 0)?.rates.get(id)
    }}
}
export type RelativeSource = ReturnType<typeof relativeSource>
