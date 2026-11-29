import { describe, expect, it } from 'vitest'
import { withAppLocale } from '../../i18n/locale'
import { catalog } from '../catalog'
import { documentForIndependentCopy } from '../builtinLocale'
import { createTaskSnapshot, decodeTaskSnapshot, openTaskCopy } from '../../sharing/snapshot'
import { mathTopicsFor } from '../catalogTopics'
import { resolveStatement } from '../statementBindings'
import { bankProblems, builtinDocument, taskbookMetadataFor } from '../taskbookMetadata'
import { parseBuiltinLink } from '../../library/builtinLinks'
import { serializeLessonDocument } from '../../library/storage'
import { fipiExamples } from './fipi'

describe('the editable models of official methodological examples', () => {
  it.each(fipiExamples)('$id opens from its source and keeps editable provenance, given quantities and question', example => {
    const fromBank = bankProblems.find(item => item.id === example.id)!
    expect(fromBank.official).toBe(true)
    expect(fromBank.exactLessonId).toBe(example.id)
    const link = parseBuiltinLink(new URL('https://local.test/motion/?lesson=' + fromBank.exactLessonId), catalog)
    if (link?.kind !== 'found') throw new Error('Missing model for official source ' + example.id)
    expect(taskbookMetadataFor(link.lesson.id)).toMatchObject({origin:'source-model', source:{url:fromBank.url}})
    expect(mathTopicsFor(link.lesson.id).length).toBeGreaterThan(0)
    const doc = serializeLessonDocument(structuredClone(builtinDocument(link.lesson)))
    const statement = resolveStatement(doc)
    expect(statement).toMatchObject({missing:0, unknown:0, mode:'linked'})
    expect(statement.text).not.toContain('..')
    expect(doc.statement?.nodes.some(node => node.kind === 'reference' && node.reference.kind === 'question')).toBe(true)
    for (const p of doc.lesson.parameters.filter(p => !p.given)) p.value = '123'
    expect(resolveStatement(doc)).toEqual(statement)
  })

  it('describes FIPI 20.3 as simultaneous opposing motion and preserves its source reference', () => {
    const id = 'fipi-mr2026-basic-20.3'
    const row = bankProblems.find(problem => problem.id === id)!
    for (const [locale, family, reference] of [
      ['ru', 'Встречное движение при одновременном старте', 'пример 20.3 (2026)'],
      ['en', 'Meeting after simultaneous starts', 'example 20.3 (2026)'],
    ] as const) withAppLocale(locale, () => {
      expect(row.title.endsWith(' · ' + reference)).toBe(true)
      expect(row.family).toBe(family)
      expect(row.exactLessonId).toBe(id)
      expect(taskbookMetadataFor(id)).toMatchObject({family, source:{url:row.url}})
      expect(mathTopicsFor(id).map(topic => topic.id)).toEqual(['math:opposite', 'math:inference'])
    })
  })

  it('uses the source departures for the topic and its filter key', () => {
    const simultaneousIds = ['reshu-profile-99588', 'reshu-profile-99589', 'fipi-mr2026-basic-20.3']
    const staggeredIds = ['reshu-profile-99590', 'reshu-profile-99591', 'fipi-mr2026-basic-20.4']
    const records = (ids: string[]) => ids.map(id => bankProblems.find(problem => problem.id === id)!)
    const simultaneous = records(simultaneousIds)
    const staggered = records(staggeredIds)
    const simultaneousKey = simultaneous[0].familyKey
    const staggeredKey = staggered[0].familyKey
    expect(simultaneousKey).not.toBe(staggeredKey)
    for (const [locale, simultaneousLabel, staggeredLabel] of [
      ['ru', 'Встречное движение при одновременном старте', 'Встречное движение при разном времени старта'],
      ['en', 'Meeting after simultaneous starts', 'Meeting after staggered starts'],
    ] as const) withAppLocale(locale, () => {
      for (const problem of simultaneous) expect(problem).toMatchObject({familyKey:simultaneousKey, family:simultaneousLabel})
      for (const problem of staggered) expect(problem).toMatchObject({familyKey:staggeredKey, family:staggeredLabel})
    })
  })

  it('uses native settings for the sea, combined travel and abstract motion', () => {
    const setting = (id: string) => bankProblems.find(problem => problem.id === id)!.environment
    expect(setting('reshu-profile-99610')).toBe('sea')
    expect(setting('fipi-mr2026-basic-20.1')).toBe('sea-air')
    expect(setting('reshu-profile-99604')).toBe('sea-air')
    expect(setting('reshu-basic-506731')).toBeUndefined()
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

  it('only offers an exact model for a source that has an editable classroom lesson', () => {
    const exactSources = bankProblems.filter(item => item.exactLessonId).map(item => item.id)
    expect(new Set(exactSources)).toEqual(new Set(fipiExamples.map(example => example.id)))
    expect(bankProblems.find(item => item.id === 'fipi-mr2026-profile-9.1')?.exactLessonId).toBeUndefined()
    expect(bankProblems.find(item => item.id === 'fipi-mr2026-profile-9.6')?.exactLessonId).toBeUndefined()
  })
})
