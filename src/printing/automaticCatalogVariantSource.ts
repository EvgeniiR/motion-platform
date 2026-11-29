import { documentForIndependentCopy } from '../content/builtinLocale'
import { builtinTemplate } from '../content/builtinStatement'
import { catalog } from '../content/catalog'
import { resolveStatement } from '../content/statementBindings'
import { canonicalJson } from '../domain/canonicalJson'
import type { Lesson } from '../domain/model'
import { withoutSceneArtwork } from '../domain/sceneArtwork'
import { withAppLocale } from '../i18n/locale'
import { catalogStatementLocales, hasDetachedVariantId } from '../variants/catalogVariantStatement'
import { fitsVariantValues, type VariantValues } from '../variants/model'
import { isAdmissibleAutomaticVariant } from '../variants/search'
import { variantInputs, varyLesson } from '../variants/sources'

function templateKey(lesson: Lesson): string {
  const {scene, question} = lesson
  return JSON.stringify([scene.environment, question.kind, scene.actors.map(actor => actor.id),
    scene.landmarks.map(mark => mark.id)])
}

let templates: Map<string, Lesson[]> | undefined

function candidates(lesson: Lesson): readonly Lesson[] {
  if (!templates) {
    templates = new Map()
    for (const source of catalog) {
      if (builtinTemplate(source.id)) continue
      const key = templateKey(source)
      const group = templates.get(key)
      if (group) group.push(source)
      else templates.set(key, [source])
    }
  }
  return templates.get(templateKey(lesson)) ?? []
}

function model(lesson: Lesson): string {
  const {id: _id, title: _title, parameters, scene, ...premises} = withoutSceneArtwork(lesson)
  const {duration: _duration, ...geometry} = scene
  return canonicalJson({...premises, scene:geometry, parameters:parameters.map(parameter => {
    const {id,label,unit,given,role,domain} = parameter
    // The editable illustration of an unknown supplies no premise.
    return {id,label,unit,given,role,domain,...(given && {value:parameter.value})}
  })})
}

/** Recover an automatic variant's teaching context at print time from its
 * complete disclosed model. The ID only limits where the check runs. */
export function automaticCatalogVariantSource(lesson: Lesson, condition: string): string | undefined {
  if (!hasDetachedVariantId(lesson.id)) return
  const originals = candidates(lesson)
  if (originals.length === 0) return

  let matched: {original:Lesson; values?:VariantValues} | undefined
  try {
    if (resolveStatement({lesson}).text !== condition) return
    const actual = model(lesson)
    const current = new Map(variantInputs(lesson).map(({id,value}) => [id,value]))
    for (const original of originals) {
      const changed = variantInputs(original).flatMap(({id,value}) => {
        const next = current.get(id)
        return next === undefined || next === value ? [] : [{id, before:value, after:next}]
      })
      const values = changed.length ? Object.fromEntries(changed.map(({id,after}) => [id,after])) : undefined
      if (values && !fitsVariantValues(values)) continue
      try {
        // A later worksheet can restore all of the original catalogue givens.
        const varied = values ? varyLesson(original,values) : original
        const locale = catalogStatementLocales.find(language => withAppLocale(language, () => {
          const copy = documentForIndependentCopy({lesson:varied}).lesson
          return model(copy) === actual &&
            resolveStatement({lesson:varied}).text === resolveStatement({lesson:{...copy,id:lesson.id}}).text
        }))
        if (!locale) continue

        // Even a numerically valid substitution cannot establish catalogue
        // semantics unless its change is disclosed by the current condition.
        if (changed.some(({id,before}) => {
          const reverted = varyLesson(original,{...values,[id]:before})
          const copy = withAppLocale(locale, () => documentForIndependentCopy({lesson:reverted}).lesson)
          return resolveStatement({lesson:{...copy,id:lesson.id}}).text === condition
        })) continue
      } catch {
        continue
      }
      if (matched !== undefined) return
      matched = {original,values}
    }
  } catch {
    return
  }
  if (matched && (!matched.values || isAdmissibleAutomaticVariant(matched.original,matched.values))) return matched.original.id
}
