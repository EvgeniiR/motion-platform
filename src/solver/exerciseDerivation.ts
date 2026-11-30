import { exercises } from '../content/exercises'
import type { DerivationModelTable } from '../content/exercises/model'
import { exercisePremiseShape } from '../content/exercises/premiseShape'
import { DomainError } from '../domain/errors'
import type { Lesson, Parameter } from '../domain/model'
import { q } from '../domain/rational'
import { resolveQuantity } from '../domain/units'
import { tr } from '../i18n/messages'
import { format, type Solution, unitName } from './facts'
import { modelTable } from './modelTable'

const authored = new Map<string, typeof exercises>()
for (const exercise of exercises) {
  if (!exercise.derivation) continue
  const key = exercisePremiseShape(exercise.lesson)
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

function displayModel(template: DerivationModelTable, quantities: Map<string, Parameter>) {
  const render = (text: [string, string]) => displayBody(tr(...text), quantities)
  const model = modelTable(render(template.title), template.columns.map(render),
    template.rows.map(row => ({label:render(row.label), values:row.values.map(render), total:row.total})),
    template.rowHeading && render(template.rowHeading))
  return model && template.followup ? {...model, followup:render(template.followup)} : model
}

/** A catalogue derivation changes the explanation only after the solver proves
 * the requested value from the current lesson. */
export function exerciseDerivation(lesson: Lesson, result: Solution): Solution {
  const {question} = lesson
  if (result.status !== 'solved' || question.kind !== 'parameter' || !lesson.relations?.length) return result
  const source = authored.get(exercisePremiseShape(lesson))?.find(candidate => lesson.scene.actors.every((actor, i) => {
    const matches = (original: string | undefined, shown: string | undefined) => original === shown ||
      (original !== undefined && shown !== undefined && candidate.labels[original] === shown)
    const original = candidate.lesson.scene.actors[i]
    return matches(original.name, actor.name) && matches(original.trialId, actor.trialId)
  }))
  if (!source?.derivation) return result

  const quantities = new Map(lesson.parameters.filter(p => p.given).map(p => [p.id, p]))
  const {calculations, answer, positive, integers, steps} = source.derivation
  try {
    for (const [id, expression, unit] of calculations) {
      const value = resolveQuantity(expression, [...quantities.values()], unit).toString()
      quantities.set(id, {id, label:id, given:true, value, unit})
    }
    if (positive?.some(id => q(quantities.get(id)!.value).cmp(0) <= 0) ||
        integers?.some(id => q(quantities.get(id)!.value).denominator !== 1n)) return result
    const target = lesson.parameters.find(p => p.id === question.paramId)!
    const value = resolveQuantity({param:answer}, [...quantities.values()], target.unit).toString()
    if (value !== result.answerKey) return result
    return {...result, steps:steps.map(([title, body, model], i) => ({
      methodKey:'exercise-derivation:' + i,
      title:tr(...title),
      body:displayBody(tr(...body), quantities),
      ...(model && {model:displayModel(model, quantities)}),
    }))}
  } catch (error) {
    if (error instanceof DomainError || error instanceof RangeError) return result
    throw error
  }
}
