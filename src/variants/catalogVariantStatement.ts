import { withoutSceneArtwork } from '../domain/sceneArtwork'
import { displayDocument, documentForIndependentCopy } from '../content/builtinLocale'
import { catalog } from '../content/catalog'
import { exerciseById } from '../content/exercises'
import type { LinkedStatement, StatementSource } from '../content/statementBindings'
import { builtinDocument } from '../content/taskbookMetadata'
import { withReleasedStatementWording, withStatementEdition } from '../content/statementWording'
import { parameterIds } from '../domain/model'
import { withAppLocale, type AppLocale } from '../i18n/locale'
import { isOriginalBuiltinCondition } from '../library/builtinLinks'
import { sameLessonDocument, type LessonDocument } from '../library/storage'
import { variantInputs, varyLesson } from './sources'
import { velocityGraphFigureValues } from './speedProfileVariants'

export const catalogStatementLocales = ['ru', 'en'] as const

export function isCatalogVariantStatement(doc: StatementSource): boolean {
  return doc.statement !== undefined && catalogVariantSource(doc) !== undefined
}

export function catalogVariantSource(doc: StatementSource): string | undefined {
  if (doc.statement) {
    return isOriginalBuiltinCondition(doc, catalog) ? doc.lesson.id : detachedCatalogVariantSource(doc)
  }
  // Cards prepared from the scene can still use the unchanged catalogue model.
  const original = catalog.find(lesson => lesson.id === doc.lesson.id)
  if (original && isOriginalBuiltinCondition({...doc, statement:builtinDocument(original).statement}, catalog)) return original.id
}

/** The rest of the model, including incidental quantities used for playback,
 * stays fixed when adapting an editorial catalogue statement. */
export function catalogWordingInputs(doc: StatementSource) {
  const inputs = variantInputs(doc.lesson)
  if (catalogWordingUsesSpeedProfileFigure(doc)) {
    const figure = velocityGraphFigureValues(doc.lesson)
    return inputs.filter(input => Object.hasOwn(figure, input.id))
  }
  const bindings = catalogStatementLocales.map(locale => withAppLocale(locale, () => {
    const references = displayDocument(doc).statement?.nodes.flatMap(node =>
      node.kind === 'reference' ? [node.reference] : []) ?? []
    const ids = new Set<string>()
    for (const reference of references) {
      if (reference.kind === 'parameter' && reference.field === 'value') ids.add('parameter:' + reference.paramId)
      if (reference.kind === 'workComparisonFact') ids.add('work:' + reference.factId + ':value')
      if (reference.kind === 'question' && doc.lesson.question.kind === 'separation') {
        const minutes = doc.lesson.question.minutes
        if (typeof minutes === 'string') ids.add('question:minutes')
        else for (const id of parameterIds(minutes)) ids.add('parameter:' + id)
      }
    }
    return ids
  }))
  return inputs.filter(input => bindings.every(ids => ids.has(input.id)))
}

type CatalogCopy = {original:LessonDocument; locale:AppLocale; released?:boolean}
let copyTemplates: Map<string,CatalogCopy[]> | undefined

function signature(statement: LinkedStatement) {
  // Catalogue templates preserve the wording and order of every paragraph.
  // Narrow the search by those literals before matching the full model.
  return JSON.stringify(statement.nodes.flatMap(node => node.kind === 'text' ? [node.text] : []))
}

function sourceCopies(statement: LinkedStatement) {
  if (!copyTemplates) {
    copyTemplates = new Map()
    for (const lesson of catalog) {
      const original = builtinDocument(lesson)
      if (!original.statement) continue
      for (const locale of catalogStatementLocales) {
        const current = withAppLocale(locale, () => displayDocument(original))
        const entries: {key:string; released?:boolean}[] = [{key:signature(current.statement!)}]
        if (lesson.id.startsWith('exercise-')) {
          const released = withAppLocale(locale, () => withReleasedStatementWording(() => displayDocument(original)))
          const key = signature(released.statement!)
          if (key !== entries[0].key) entries.push({key,released:true})
        }
        for (const {key,released} of entries) {
          const matches = copyTemplates.get(key) ?? []
          matches.push({original,locale,released})
          copyTemplates.set(key,matches)
        }
      }
    }
  }
  return copyTemplates.get(signature(statement)) ?? []
}

/** An opened variant can reproduce its catalogue model and wording from its
 * visible substitutions. The detached ID alone never verifies a condition. */
export function isDetachedCatalogVariantCondition(doc: StatementSource): boolean {
  return detachedCatalogVariantSource(doc) !== undefined
}

export function hasDetachedVariantId(id: string): boolean {
  return /^variant-[0-9]+(?:-[0-9]+){3}$/u.test(id)
}

export function catalogWordingUsesSpeedProfileFigure(doc: StatementSource) {
  if (doc.lesson.question.kind !== 'speedProfile') return false
  const id = detachedCatalogVariantSource(doc) ?? doc.lesson.id
  return exerciseById.get(id)?.statementEvidence === 'speed-profile-graph'
}

function detachedCatalogVariantSource(doc: StatementSource): string | undefined {
  if (!doc.statement || doc.statementOverride !== undefined || !hasDetachedVariantId(doc.lesson.id)) return
  const copies = sourceCopies(doc.statement)
  if (!copies.length) return
  const current = new Map(variantInputs(doc.lesson).map(input => [input.id,input.value]))
  return copies.find(({original,locale,released}) => {
    const values = Object.fromEntries(catalogWordingInputs(original).flatMap(({id,value}) => {
      const changed = current.get(id)
      return changed === undefined || changed === value ? [] : [[id,changed]]
    }))
    if (!Object.keys(values).length) return false
    try {
      const lesson = varyLesson(original.lesson, values)
      const render = () => documentForIndependentCopy({...original,lesson})
      const matches = (expected: LessonDocument) => {
        const candidate = {...expected, statement:doc.statement,
          lesson:{...doc.lesson,id:expected.lesson.id,title:expected.lesson.title}}
        return sameLessonDocument({...candidate, lesson:withoutSceneArtwork(candidate.lesson)},
          {...expected, lesson:withoutSceneArtwork(expected.lesson)})
      }
      return withAppLocale(locale, () => {
        if (released) return matches(withReleasedStatementWording(render))
        if (matches(render())) return true
        // Earlier copies can have the same bound paragraph and original actor names.
        return matches(withStatementEdition('sceneComparisons',render))
      })
    } catch {
      return false
    }
  })?.original.lesson.id
}
