import { describe, expect, it } from 'vitest'
import { withAppLocale } from '../../i18n/locale'
import { catalog } from '../catalog'
import { documentForIndependentCopy } from '../builtinLocale'
import { createTaskSnapshot, decodeTaskSnapshot, openTaskCopy } from '../../sharing/snapshot'
import { mathTopicsFor } from '../catalogTopics'
import { resolveStatement } from '../statementBindings'
import { builtinDocument, taskbookMetadataFor } from '../taskbookMetadata'
import { parseBuiltinLink } from '../../library/builtinLinks'
import { serializeLessonDocument } from '../../library/storage'
import { fipiExamples } from './fipi'

describe('the editable models of official methodological examples', () => {
  it.each(fipiExamples)('$id opens from an existing lesson link with editable givens and question', example => {
    const link = parseBuiltinLink(new URL('https://local.test/motion/?lesson=' + example.id), catalog)
    if (link?.kind !== 'found') throw new Error('Missing model for official source ' + example.id)
    expect(taskbookMetadataFor(link.lesson.id)?.family).toBeTruthy()
    expect(mathTopicsFor(link.lesson.id).length).toBeGreaterThan(0)
    const doc = serializeLessonDocument(structuredClone(builtinDocument(link.lesson)))
    const statement = resolveStatement(doc)
    expect(statement).toMatchObject({missing:0, unknown:0, mode:'linked'})
    expect(statement.text).not.toContain('..')
    expect(doc.statement?.nodes.some(node => node.kind === 'reference' && node.reference.kind === 'question')).toBe(true)
    for (const p of doc.lesson.parameters.filter(p => !p.given)) p.value = '123'
    expect(resolveStatement(doc)).toEqual(statement)
  })

  it.each(['fipi-mr2026-basic-20.1', 'fipi-mr2026-basic-20.2'])('asks for the whole-trip average in %s, including in a shared copy', id => {
    const doc = builtinDocument(catalog.find(lesson => lesson.id === id)!)
    for (const [locale, question] of [
      ['ru', 'Найдите среднюю скорость за весь путь. Ответ дайте в км/ч.'],
      ['en', 'Find the average speed for the whole trip. Give your answer in km/h.'],
    ] as const) withAppLocale(locale, () => {
      const full = resolveStatement(doc).text
      expect(full.endsWith(question)).toBe(true)
      const copy = documentForIndependentCopy(doc)
      const publicIllustrations = Object.fromEntries(copy.lesson.parameters.filter(p => !p.given).map(p => [p.id, p.value]))
      const shared = openTaskCopy(decodeTaskSnapshot(createTaskSnapshot(copy, {publicIllustrations})))
      expect(resolveStatement(shared).text).toBe(full)
    })
  })

})
