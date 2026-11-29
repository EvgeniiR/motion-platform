import { describe, expect, it } from 'vitest'
import { displayLesson } from '../content/builtinLocale'
import { catalog } from '../content/catalog'
import { resolveStatement } from '../content/statementBindings'
import { builtinDocument } from '../content/taskbookMetadata'
import { withAppLocale } from '../i18n/locale'
import { decodeLessonDocument } from '../library/storage'
import { runVariants } from '../variants/engine'
import { readPrintPremises } from './printPremises'

function builtin(id: string) {
  return builtinDocument(structuredClone(catalog.find(lesson => lesson.id === id)!))
}

describe('verified print premises', () => {
  it.each(['ru', 'en'] as const)('preserves genuine catalogue evidence after a stored JSON round trip in %s', language => {
    withAppLocale(language, () => {
      for (const id of ['practice-flow-paired-pump-tests', 'lake-paddling-distance']) {
        const original = builtin(id)
        const statement = resolveStatement(original).text
        const reordered = JSON.stringify(original, (_key, value: unknown) => {
          if (value === null || typeof value !== 'object' || Array.isArray(value)) return value
          return Object.fromEntries(Object.entries(value).sort(([a], [b]) => b.localeCompare(a)))
        })
        const document = decodeLessonDocument(JSON.parse(reordered))
        document.lesson.scene.duration = '123456'
        expect(resolveStatement(document).text).toBe(statement)
        expect(readPrintPremises(displayLesson(document.lesson), statement)?.catalogId).toBe(id)
      }
    })
  })

  it('keeps a checked catalogue identity when a variant alters a literal route mark', async () => {
    const source = builtin('lake-paddling-distance')
    const values = {'landmark:buoy:at':'11/2', 'parameter:restart':'75/2', 'parameter:reading':'95'}
    const {added} = await runVariants(source, {kind:'teacher', values})
    expect(added).toHaveLength(1)
    const row = added[0]
    const lesson = displayLesson(row.lesson)
    expect(readPrintPremises(lesson, row.statement, row.verifiedStatement, row.verifiedCatalogId)?.catalogId).toBe(source.lesson.id)
    expect(readPrintPremises(lesson, row.statement + ' Extra text.', row.verifiedStatement, row.verifiedCatalogId)).toBeUndefined()
  })

  it('refuses the catalogue identity when an edited model keeps the old linked prose', () => {
    const source = builtin('practice-flow-paired-pump-tests')
    const statement = resolveStatement(source).text
    source.lesson.scene.actors[0].stages[0].rate = '1'
    expect(readPrintPremises(displayLesson(source.lesson), statement)).toBeUndefined()
    expect(readPrintPremises(displayLesson(source.lesson), statement, source.statement)?.catalogId).toBeUndefined()
  })
})
