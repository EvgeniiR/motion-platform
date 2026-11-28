import type { Lesson, Scene } from '../domain/model'
import { illustrationIssues } from '../domain/illustration'
import { compileScene, type Simulation } from '../domain/simulation'
import { DomainError } from '../domain/validation'
import { Contradiction, project, rawParameter, type Problem, Unproved } from './facts'
import { assignments, checkedInstance } from './instances'
import { bindCandidate, reduceGivens } from './relations'
import { absoluteScene, displayLesson, relativeRing } from './sceneProjection'

type Inferred = Readonly<Record<string, string>>
interface Display {lesson: Lesson; simulation: Simulation}
export type SceneResolution =
  | (Display & {kind:'absolute'; inferred:Inferred})
  | (Display & {kind:'relative'; inferred:Inferred; referenceActorId:string})
  | {kind:'underdetermined'|'unsupported'|'inconsistent'; reason:string}

interface Projection extends Display {signature:string}
interface Family {absolute?:Projection; relative?:Projection; inferred:Inferred}

function projection(source: Lesson, scene: Scene, absolute: boolean): Projection {
  const lesson = displayLesson(source, scene, absolute)
  const simulation = compileScene(lesson)
  // Rates are constant between knots. Together with their boundary frames,
  // switches and geometry these data specify the entire visible process.
  const signature = JSON.stringify([
    simulation.extent, scene.current, scene.landmarks.map(m => m.at), scene.actors.map(a => a.length),
    simulation.events, simulation.unreached, simulation.knots.map(t => simulation.stateAt(t)),
  ])
  return {lesson, simulation, signature}
}

function tryProjection(make: () => Projection): Projection | undefined {
  try { return make() } catch (error) {
    if (error instanceof Unproved) return undefined
    throw error
  }
}

function fixedUnknowns(problem: Problem): Inferred {
  return Object.fromEntries(problem.parameters.flatMap(p => {
    const value = rawParameter(problem, p.id)
    return p.value !== undefined || value.terms.size ? [] : [[p.id, value.constant.toString()]]
  }))
}
function commonInferences(families: Family[]): Inferred {
  return Object.fromEntries(Object.entries(families[0].inferred).filter(([id, value]) =>
    families.every(family => Object.hasOwn(family.inferred, id) && family.inferred[id] === value)))
}
function rangeFailure(error: unknown) {
  return error instanceof Contradiction || error instanceof DomainError || error instanceof RangeError
}

const inconsistent = (): SceneResolution => ({kind:'inconsistent', reason:'Заданные условия противоречат друг другу.'})
const unresolved = (): SceneResolution => ({kind:'unsupported', reason:'По этим условиям пока не удалось доказать, как именно движутся участники.'})

/** Classify the projected physical scene using only the givens. Candidate
 * assignments establish existence or disprove uniqueness; only a symbolic
 * projection shared by every admissible branch may be shown automatically.
 */
export function resolveScene(lesson: Lesson): SceneResolution {
  const families: Family[] = []
  const witnessSignatures = new Set<string>()
  let uncertainBranch = false

  function examine(problem: Problem) {
    const absolute = tryProjection(() => projection(lesson, absoluteScene(problem), true))
    const relative = problem.scene.environment === 'ring'
      ? tryProjection(() => projection(lesson, relativeRing(problem), false)) : undefined
    const fixed = problem.parameters.every(p => rawParameter(problem, p.id).terms.size === 0)
    let feasible = false
    for (const instance of assignments(problem)) {
      try {
        checkedInstance(instance)
        feasible = true
        if (witnessSignatures.size < 2) {
          const candidate = absolute ?? projection(lesson, absoluteScene(instance), true)
          witnessSignatures.add(candidate.signature)
        }
        if (absolute || witnessSignatures.size >= 2) break
      } catch (error) {
        if (fixed || (!rangeFailure(error) && !(error instanceof Unproved))) throw error
      }
    }
    if (!feasible) throw new Unproved('Не найден допустимый набор значений.')
    families.push({absolute, relative, inferred:fixedUnknowns(problem)})
  }

  function visit(problem: Problem, depth: number) {
    try {
      const reduced = reduceGivens(problem)
      if (!reduced.roots) {
        examine(reduced.problem)
        return
      }
      if (depth >= 5) throw new Unproved('Слишком много вариантов корней.')
      for (const root of reduced.roots.roots) {
        visit(bindCandidate(reduced.problem, reduced.roots.id, root), depth + 1)
      }
    } catch (error) {
      if (rangeFailure(error)) return // This entire branch is inadmissible.
      if (error instanceof Unproved) uncertainBranch = true
      else throw error
    }
  }

  try {
    if (lesson.parameters.every(p => p.given)) {
      const simulation = compileScene(lesson)
      return illustrationIssues(lesson, simulation).length ? inconsistent() :
        {kind:'absolute', lesson, simulation, inferred:{}}
    }
    visit(project(lesson), 0)
    if (families.length && !uncertainBranch) {
      for (const kind of ['absolute', 'relative'] as const) {
        const view = families[0][kind]
        if (!view || !families.every(family => family[kind]?.signature === view.signature)) continue
        const common = {lesson:view.lesson, simulation:view.simulation, inferred:commonInferences(families)}
        if (kind === 'absolute') return {kind, ...common}
        return {kind, ...common, referenceActorId:view.lesson.scene.actors[0].id}
      }
    }
    if (witnessSignatures.size >= 2) return {kind:'underdetermined', reason:'Условия допускают разные положения или скорости участников.'}
    return !families.length && !uncertainBranch ? inconsistent() : unresolved()
  } catch (error) {
    return rangeFailure(error) ? inconsistent() : unresolved()
  }
}
