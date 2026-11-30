import { tr } from '../i18n/messages'
import { validateExperimentInteractions } from '../domain/experimentInteractions'
import type { Lesson, Scene, WorkRun } from '../domain/model'
import { illustrationIssues } from '../domain/illustration'
import { compileScene, type Simulation } from '../domain/simulation'
import { DomainError } from '../domain/validation'
import { Contradiction, project, rawParameter, type CaseBinding, type Problem, Unproved } from './facts'
import { analyzeWorkComparison, comparisonScene, type ComparisonWindow } from './workComparison'
import { q } from '../domain/rational'
import { premises } from './intervals'
import { assignments, checkedInstance } from './instances'
import { bindCandidate, reduceGivens } from './relations'
import { absoluteScene, displayLesson, relativeMotion } from './sceneProjection'
import { commonWorkTotal, provedWorkTotal, type WorkTotal } from './workTotal'

type Inferred = Readonly<Record<string, string>>
interface Display {lesson: Lesson; simulation: Simulation}
export type SceneResolution =
  | (Display & {kind:'absolute'; inferred:Inferred})
  | (Display & {kind:'relative'; inferred:Inferred; referenceActorId:string})
  | {kind:'underdetermined'; reason:string; workTotal?:WorkTotal; varyingParameters?:string[]; determinedAnswer?:{varyingParameters:string[]}}
  | {kind:'unsupported'|'inconsistent'; reason:string}

interface Projection extends Display {signature:string}
interface Family {absolute?:Projection; relative?:Projection; problem:Problem; inferred:Inferred}

function projection(source: Lesson, scene: Scene, absolute: boolean, unreached?: readonly string[]): Projection {
  const lesson = displayLesson(source, scene, absolute)
  const compiled = compileScene(lesson)
  const simulation = unreached ? {...compiled, unreached} : compiled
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

// When roots agree only inside the window, do not retain either root's
// unproved future commands in the display document.
function restrictToWindow(source: Lesson, view: Projection, absolute: boolean): Projection {
  const scene = view.lesson.scene
  const starts = new Map(view.simulation.events.map(event => [event.stageId, event.time.toString()]))
  const actors = scene.actors.map(actor => ({...actor, stages: actor.stages.flatMap(stage => {
    const minutes = starts.get(stage.id)
    return minutes === undefined ? [] : [{...stage, start:stage.start.kind === 'afterPrevious' ? stage.start : {kind:'time' as const, minutes}}]
  })}))
  return projection(source, {...scene, actors}, absolute, view.simulation.unreached)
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

const inconsistent = (): SceneResolution => ({kind:'inconsistent', reason:tr('Заданные условия противоречат друг другу.', 'The givens contradict one another.')})
const unresolved = (): SceneResolution => ({kind:'unsupported', reason:tr('Построить модель по условию пока не удалось.', 'The solver could not determine the model from these givens.')})

interface SceneResolutionOptions {
  comparisonWindow?: ComparisonWindow
  bindings?: readonly CaseBinding[]
}

/** Classify the physical scene from the givens and any selected proved bindings.
 * Candidate assignments establish existence or disprove uniqueness. Only a
 * symbolic projection shared by all admissible branches may show automatically.
 */
export function resolveScene(lesson: Lesson, run?: WorkRun, {comparisonWindow = 'completion', bindings = []}: SceneResolutionOptions = {}): SceneResolution {
  const families: Family[] = []
  const witnesses = new Map<string, Problem['parameters']>()
  let uncertainBranch = false

  function examine(problem: Problem) {
    const absolute = tryProjection(() => projection(lesson, absoluteScene(problem), true)) ?? tryProjection(() => {
      const trace = premises(problem)
      const unreached = problem.scene.actors.flatMap(actor => actor.stages.filter(s => !trace.starts.has(s.id)).map(s => s.id))
      return projection(lesson, absoluteScene(problem, trace), true, unreached)
    })
    const relative = (problem.scene.environment === 'ring' || problem.scene.environment === 'lake')
      ? tryProjection(() => projection(lesson, relativeMotion(problem), false)) : undefined
    const fixed = problem.parameters.every(p => rawParameter(problem, p.id).terms.size === 0)
    let feasible = false
    for (const instance of assignments(problem)) {
      try {
        checkedInstance(instance)
        feasible = true
        if (witnesses.size < 2) {
          const candidate = absolute ?? projection(lesson, absoluteScene(instance), true)
          if (!witnesses.has(candidate.signature)) witnesses.set(candidate.signature, instance.parameters)
        }
        if (absolute || witnesses.size >= 2) break
      } catch (error) {
        if (fixed || (!rangeFailure(error) && !(error instanceof Unproved))) throw error
      }
    }
    if (!feasible) throw new Unproved(tr('Не найден допустимый набор значений.', 'The solver could not find values that satisfy all the givens.'))
    families.push({absolute, relative, problem, inferred:fixedUnknowns(problem)})
  }

  function visit(problem: Problem, depth: number) {
    try {
      const reduced = reduceGivens(problem)
      if (!reduced.roots) {
        examine(reduced.problem)
        return
      }
      if (depth >= 5) throw new Unproved(tr('Слишком много вариантов корней.', 'There are too many combinations of roots for this method.'))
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
    validateExperimentInteractions(lesson)
    if (lesson.scene.repeatRoute && lesson.parameters.some(p => !p.given)) return unresolved()
    if (lesson.workComparison) {
      const analysis = analyzeWorkComparison(lesson)
      const scene = comparisonScene(lesson, run ?? lesson.workComparison.questionRun, analysis, comparisonWindow)
      if (!scene) return analysis.limitation ? {kind: 'unsupported', reason: analysis.limitation.message} :
        {kind: 'underdetermined', reason: tr('Для этого опыта возможны разные производительности.', 'Several rates are possible for this trial.')}
      const display = displayLesson(lesson, scene, true)
      return {kind: 'absolute', lesson: display, simulation: compileScene(display), inferred: {}}
    }
    if (lesson.parameters.every(p => p.given)) {
      const simulation = compileScene({...lesson, question:{kind:'custom',text:''}})
      return illustrationIssues(lesson, simulation).length ? inconsistent() :
        {kind:'absolute', lesson, simulation, inferred:{}}
    }
    let problem = project(lesson)
    for (const binding of bindings) problem = bindCandidate(problem, binding.parameterId, q(binding.value))
    visit({...problem, question:{kind:'custom',text:''}}, 0)
    if (families.length && !uncertainBranch) {
      for (const kind of ['absolute', 'relative'] as const) {
        const view = families[0][kind]
        if (!view || !families.every(family => family[kind]?.signature === view.signature)) continue
        const wholeScene = JSON.stringify(view.lesson.scene)
        const display = families.every(family => JSON.stringify(family[kind]!.lesson.scene) === wholeScene)
          ? view : restrictToWindow(lesson, view, kind === 'absolute')
        const common = {lesson:display.lesson, simulation:display.simulation, inferred:commonInferences(families)}
        if (kind === 'absolute') return {kind, ...common}
        return {kind, ...common, referenceActorId:view.lesson.scene.actors[0].id}
      }
      const workTotal = commonWorkTotal(families.map(family => provedWorkTotal(family.problem)))
      if (workTotal) return {kind:'underdetermined', workTotal, reason:tr('Вклады участников могут различаться при одном и том же общем результате.', 'Different individual contributions can produce the same total.')}
    }
    if (witnesses.size >= 2) {
      const [first, second] = witnesses.values()
      const varyingParameters = first.filter((p, i) => p.value!.cmp(second[i].value!) !== 0).map(p => p.id)
      const question = lesson.question
      if (question.kind === 'parameter' && !uncertainBranch && families.length &&
        Object.hasOwn(commonInferences(families), question.paramId)) {
        return {kind:'underdetermined', determinedAnswer:{varyingParameters},
          reason:tr('Условие определяет ответ задачи. Для построения сцены остаётся выбрать значения.', 'The givens determine the answer. The scene still needs values for some quantities.')}
      }
      return {kind:'underdetermined', varyingParameters, reason:tr('Условие допускает разные варианты движения или работы.', 'The givens allow different versions of the motion or work.')}
    }
    return !families.length && !uncertainBranch ? inconsistent() : unresolved()
  } catch (error) {
    return rangeFailure(error) ? inconsistent() : unresolved()
  }
}
