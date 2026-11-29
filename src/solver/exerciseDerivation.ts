import { exercises } from '../content/exercises'
import { DomainError } from '../domain/errors'
import type { Lesson, Parameter } from '../domain/model'
import { q } from '../domain/rational'
import { withoutSceneArtwork } from '../domain/sceneArtwork'
import { resolveQuantity } from '../domain/units'
import { tr } from '../i18n/messages'
import { format, type Solution, unitName } from './facts'

/** Match the authored premises and process without depending on a document identity,
 * disclosed numbers, private samples or playback horizon. */
function premiseShape(lesson: Lesson): string {
  const {duration: _duration, actors, ...scene} = withoutSceneArtwork(lesson).scene
  return JSON.stringify({
    scene: {...scene, actors: actors.map(({name: _name, color: _color, trialId: _trial, ...actor}) => actor)},
    parameters: lesson.parameters.map(({id, unit, given, role, domain}) => ({id, unit, given, role, domain})),
    question: lesson.question,
    relations: lesson.relations ?? [],
    eventFacts: lesson.eventFacts ?? [],
    observations: lesson.observations ?? [],
    workComparison: lesson.workComparison,
  }, (_key, value: unknown) => value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))) : value)
}

const authored = new Map<string, typeof exercises>()
for (const exercise of exercises) {
  if (!exercise.derivation) continue
  const key = premiseShape(exercise.lesson)
  const matches = authored.get(key) ?? []
  matches.push(exercise)
  authored.set(key, matches)
}

function displayBody(body: string, quantities: Map<string, Parameter>): string {
  return body.replace(/\{([a-z][a-z0-9]*)(!)?\}(\.)?/giu, (_token, id: string, bare?: string, dot?: string) => {
    const quantity = quantities.get(id)
    if (!quantity) throw Error('Unknown proof quantity ' + id)
    const value = q(quantity.value)
    const unit = bare || quantity.unit === '1' ? '' : unitName(quantity.unit, value)
    const text = format(value) + (unit ? ' ' + unit : '')
    return text + (dot && !text.endsWith('.') ? dot : '')
  })
}

/** A catalogue derivation changes the explanation only after the solver proves
 * the requested value from the current lesson. */
export function exerciseDerivation(lesson: Lesson, result: Solution): Solution {
  const {question} = lesson
  if (result.status !== 'solved' || question.kind !== 'parameter' || !lesson.relations?.length) return result
  const source = authored.get(premiseShape(lesson))?.find(candidate => lesson.scene.actors.every((actor, i) => {
    const matches = (original: string | undefined, shown: string | undefined) => original === shown ||
      (original !== undefined && shown !== undefined && candidate.labels[original] === shown)
    const original = candidate.lesson.scene.actors[i]
    return matches(original.name, actor.name) && matches(original.trialId, actor.trialId)
  }))
  if (!source?.derivation) return result

  const quantities = new Map(lesson.parameters.filter(p => p.given).map(p => [p.id, p]))
  const {calculations, answer, positive, steps} = source.derivation
  try {
    for (const [id, expression, unit] of calculations) {
      const value = resolveQuantity(expression, [...quantities.values()], unit).toString()
      quantities.set(id, {id, label:id, given:true, value, unit})
    }
    if (positive?.some(id => q(quantities.get(id)!.value).cmp(0) <= 0)) return result
    const target = lesson.parameters.find(p => p.id === question.paramId)!
    const value = resolveQuantity({param:answer}, [...quantities.values()], target.unit).toString()
    if (value !== result.answerKey) return result
    return {...result, steps:steps.map(([title, body], i) => ({
      methodKey:'exercise-derivation:' + i,
      title:tr(...title),
      body:displayBody(tr(...body), quantities),
    }))}
  } catch (error) {
    if (error instanceof DomainError || error instanceof RangeError) return result
    throw error
  }
}
