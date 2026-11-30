import { describe, expect, it } from 'vitest'
import { withAppLocale } from '../i18n/locale'
import { readPrintPremises } from '../printing/printPremises'
import { solve } from '../solver/solve'
import { catalog } from './catalog'
import { generatedStatementNodes, generateStatement } from './statement'
import { resolveStatement } from './statementBindings'
import { withStatementEdition } from './statementWording'
import { builtinDocument } from './taskbookMetadata'

function example(id: string) {
  return structuredClone(catalog.find(lesson => lesson.id === id)!)
}

describe('orders with a common change of phase', () => {
  it.each([
    ['work-simultaneous-swap', ['sheets', 'factor'], '64'],
    ['work-transfer-between-teams', ['first', 'second', 'moved', 'before'], '10'],
  ] as const)('keeps live premises and preserves authored wording for %s', (id, givenIds, answer) => {
    const lesson = example(id)
    for (const locale of ['ru', 'en'] as const) withAppLocale(locale, () => {
      const text = generateStatement(lesson)
      const statement = {version: 1 as const, nodes: generatedStatementNodes(lesson)}
      expect(text).not.toMatch(/По условию|We are given|для показа|in the illustration|\.\./u)
      expect(resolveStatement({lesson, statement})).toMatchObject({text, missing: 0, unknown: 0})
      const printed = readPrintPremises(lesson, text)!
      for (const paramId of givenIds) expect(printed.has({kind: 'parameter', paramId, field: 'value'})).toBe(true)
      const doc = builtinDocument(lesson)
      expect(resolveStatement(doc)).toEqual(withStatementEdition('sceneComparisons', () => resolveStatement(doc)))
      const solution = solve(lesson)
      expect(solution).toMatchObject({status: 'solved', answerKey: answer})
      if (id === 'work-simultaneous-swap') {
        expect(solution.steps[0].title).toBe(locale === 'ru' ? 'Сравним время двух этапов' : 'Compare the two phase durations')
        expect(solution.steps[1].model?.rows[0].values).toEqual(['2', '2', '2 × 2 = 4'])
      }
    })
  })

  it('states the opposite phase ratios without assigning workers to the orders', () => {
    const lesson = example('work-simultaneous-swap')
    for (const actor of lesson.scene.actors) actor.name = 'Новая подпись ' + actor.id
    const text = generateStatement(lesson)
    expect(text).toContain('Первый этап для обоих заказов закончился в один и тот же момент.')
    expect(text).toContain('производительности до смены этапа к производительности после смены равно 2 : 1')
    expect(text).toContain('производительности после смены к производительности до смены равно 2 : 1')
    expect(text).toContain('на каждом этапе выполнили ровно половину работы')
    expect(text).not.toContain('Новая подпись')
    const statement = {version: 1 as const, nodes: generatedStatementNodes(lesson)}
    lesson.parameters.find(p => p.id === 'sheets')!.value = '125'
    expect(resolveStatement({lesson, statement}).text).toContain('125 шт.')
    expect(solve(lesson)).toMatchObject({status: 'solved', answerKey: '100'})
  })

  it('states opposing headcount changes and retains new captions and stronger constraints', () => {
    const lesson = example('work-transfer-between-teams')
    lesson.id = 'teacher-two-teams'
    const total = lesson.parameters.find(p => p.id === 'total')!
    total.domain!.max = '12'
    lesson.relations![0].label = 'Уточнение преподавателя.'
    const text = generateStatement(lesson)
    expect(text).toContain('Через 4 ч после начала в первой бригаде стало на 5 чел. больше, а во второй — на столько же меньше.')
    expect(text).toContain('Уточнение преподавателя.')
    expect(text).toContain('≤ 12 ч.')
    const statement = {version: 1 as const, nodes: generatedStatementNodes(lesson)}
    lesson.parameters.find(p => p.id === 'before')!.value = '2'
    expect(resolveStatement({lesson, statement}).text).toContain('Через 2 ч после начала')
    expect(solve(lesson)).toMatchObject({status: 'solved', answerKey: '5'})
  })

  it('leaves unsupported tracks and unrelated constraints in the technical fallback', () => {
    const swap = example('work-simultaneous-swap')
    swap.scene.actors[0].stages[1].start = {kind: 'time', minutes: '20'}
    expect(generateStatement(swap)).not.toContain('Первый этап для обоих заказов закончился в один и тот же момент.')
    expect(generateStatement(swap)).toContain('По условию')

    const teams = example('work-transfer-between-teams')
    teams.relations!.push({id: 'additional', label: 'Уточнение', left: {param: 'first'}, right: '8', unit: 'чел.'})
    expect(generateStatement(teams)).toContain('Уточнение')
    expect(generateStatement(teams)).toContain('По условию')
  })
})
