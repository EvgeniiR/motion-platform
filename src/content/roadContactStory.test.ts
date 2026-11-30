import { describe, expect, it } from 'vitest'
import { withAppLocale } from '../i18n/locale'
import { readPrintPremises } from '../printing/printPremises'
import { solve } from '../solver/solve'
import { runVariants } from '../variants/engine'
import { catalog } from './catalog'
import { generatedStatementNodes, generateStatement } from './statement'
import { resolveStatement } from './statementBindings'
import { withFirstSceneStoryWording } from './statementWording'
import { builtinDocument } from './taskbookMetadata'

function example(id: string) {
  return structuredClone(catalog.find(lesson => lesson.id === id)!)
}

describe('road conditions built around meetings and overtakes', () => {
  it.each([
    'practice-encounter-ridge', 'practice-encounter-lighthouse', 'practice-encounter-lookout-stop',
    'fipi-mr2026-basic-20.3', 'fipi-mr2026-basic-20.4',
    'practice-encounter-returning-courier', 'practice-encounter-three-riders',
    'exercise-cars-after-passing',
  ])('states the encounter while preserving authored copy and typed sources in %s', id => {
    const lesson = example(id)
    const catalogDoc = builtinDocument(lesson)
    for (const locale of ['ru','en'] as const) withAppLocale(locale, () => {
      const text = generateStatement(lesson)
      expect(text).not.toMatch(/Координата отметки|Landmark .* is at/u)
      expect(text).not.toMatch(/По условию|We are given/u)
      const statement = {version:1 as const, nodes:generatedStatementNodes(lesson)}
      expect(resolveStatement({lesson,statement})).toMatchObject({text,missing:0,unknown:0})
      expect(resolveStatement(catalogDoc)).toEqual(withFirstSceneStoryWording(() => resolveStatement(catalogDoc)))
    })
  })

  it('states the gap interval while keeping its answer in the proof', () => {
    const lesson = example('exercise-cars-after-passing')
    lesson.id = 'teacher-two-cars'
    const statement = {version:1 as const,nodes:generatedStatementNodes(lesson)}
    const text = resolveStatement({lesson,statement}).text
    expect(text).toContain('два автомобиля находятся рядом')
    expect(text).toContain('От начала отсчёта проходит 15 мин.')
    expect(text).not.toContain('7,5')
    lesson.parameters.find(p => p.id === 'mins')!.value = '30'
    expect(resolveStatement({lesson,statement}).text).toContain('От начала отсчёта проходит 30 мин.')
    expect(solve(lesson)).toMatchObject({status:'solved',answerKey:'15'})
    lesson.relations![0].right = '5'
    expect(generateStatement(lesson)).toContain('По условию')
  })

  it('states the turnaround rules while allowing a meeting during a long stop', () => {
    const lesson = example('practice-encounter-lookout-stop')
    lesson.id = 'teacher-walkers'
    lesson.scene.landmarks.push({id:'spare-sign',label:'Ненужный знак',at:'3'})
    const statement = {version:1 as const,nodes:generatedStatementNodes(lesson)}
    const read = () => resolveStatement({lesson,statement}).text
    expect(read()).toContain('на 15 мин, затем возвращается')
    expect(read()).not.toContain('Ненужный знак')
    lesson.parameters.find(p => p.id === 'pause')!.value = '50'
    expect(read()).toContain('на 50 мин, затем возвращается')
    expect(read()).toBe(generateStatement(lesson))
    expect(solve(lesson)).toMatchObject({status:'solved',answerKey:'9'})
  })

  it('states only the measured time and path for cars leaving together from opposite ends', () => {
    const lesson = example('fipi-mr2026-basic-20.3')
    lesson.id = 'teacher-opposing-travel'
    const statement = {version:1 as const,nodes:generatedStatementNodes(lesson)}
    const condition = () => resolveStatement({lesson,statement}).text
    expect(condition()).toContain('Через 2 ч после выезда они встречаются.')
    expect(condition()).toContain('От пункта Б до места встречи 170 км.')
    expect(condition()).not.toMatch(/75 км\/ч|85 км\/ч/u)
    const measured = lesson.parameters.find(p => p.id === 'fromB')!
    const premises = readPrintPremises(lesson,condition())!
    expect(premises.has({kind:'parameter',paramId:measured.id,field:'value'})).toBe(true)
    measured.value = '160'
    expect(condition()).toContain('От пункта Б до места встречи 160 км.')
    expect(condition()).toBe(generateStatement(lesson))
    expect(solve(lesson)).toMatchObject({status:'solved',answerKey:'80'})
  })

  it.each([
    ['practice-encounter-returning-courier',{'parameter:span':'220','parameter:riderSpeed':'132'},'132'],
    ['practice-encounter-three-riders',{'parameter:firstSpeed':'24','parameter:secondSpeed':'16'},'40'],
  ] as const)('keeps physical observations and their bindings in variants of %s', async (id,values,key) => {
    const lesson = example(id)
    lesson.id = 'teacher-' + id
    const statement = {version:1 as const,nodes:generatedStatementNodes(lesson)}
    const variants = await runVariants({lesson,statement},{kind:'teacher',values})
    expect(variants.status,variants.message).toBe('ok')
    expect(variants.added[0]?.solution.answerKey).toBe(key)
    expect(variants.added[0].statement).toBe(generateStatement(variants.added[0].lesson))
  })

  it('keeps explicit annotations and refuses to paraphrase an unmatched meeting equation', () => {
    const lesson = example('practice-encounter-returning-courier')
    lesson.relations![0].label = 'Дополнительная запись учителя.'
    const distance = lesson.parameters.find(p => p.id === 'meetingPlace')!
    distance.domain!.max = '100'
    const text = generateStatement(lesson)
    expect(text).toContain('в тот же момент')
    expect(text).toContain('Дополнительная запись учителя.')
    expect(text).toContain('≤ 100 км')

    const otherTime = lesson.relations![0]
    otherTime.right = {op:'add',left:otherTime.right,right:'1'}
    const fallback = generateStatement(lesson)
    expect(fallback).not.toContain('возвращается к месту старта в тот же момент')
    expect(fallback).toContain('Дополнительная запись учителя.')
  })
})
