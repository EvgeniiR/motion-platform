import { expect, it } from 'vitest'
import { withReleasedStatementWording } from './statementWording'
import { catalog } from './catalog'
import { generatedStatementNodes } from './statement'
import { decodeLinkedStatement, resolveStatement, statementTextNode } from './statementBindings'
import { solve } from '../solver/solve'

it('describes a full normalized work target as one whole order', () => {
  const lesson = structuredClone(catalog.find(item => item.id === 'work-compared-machinists')!)
  lesson.scene = { ...lesson.scene, unit: 'работа', extent: '1', initialStock: '0' }
  lesson.question = { kind: 'stockTarget', target: '1' }
  const automatic = resolveStatement({ lesson }).text
  expect(automatic).toContain('Вместе они выполняют всю работу за 20 мин.')
  expect(resolveStatement({ lesson, statement: decodeLinkedStatement({ version: 1, nodes: generatedStatementNodes(lesson) }) }).text)
    .toBe(automatic)
})

it('keeps typed comparison data and the requested run live while preserving authored prose', () => {
  const lesson = structuredClone(catalog.find(item => item.id === 'work-compared-machinists')!)
  const statement = decodeLinkedStatement({
    version:1, nodes:[statementTextNode('Сначала обсудите 42 детали. '), ...generatedStatementNodes(lesson)],
  })
  const references = statement.nodes.flatMap(node => node.kind === 'reference' ? [node.reference] : [])
  expect(references).toEqual([
    {kind:'workComparisonSetup'}, {kind:'workComparisonFact',factId:'joint-order'},
    {kind:'workComparisonFact',factId:'solo-gap'}, {kind:'question'},
  ])
  expect(solve(lesson).answer).toBe('70 мин')
  expect(resolveStatement({lesson,statement}).text).not.toContain('70 мин')
  lesson.scene.actors[1].name = 'Максим'
  lesson.scene.extent = '100'
  lesson.scene.initialStock = '16'
  lesson.workComparison!.questionRun = 'first'
  lesson.workComparison!.facts.reverse()
  lesson.workComparison!.facts[0].value = '0'
  const changed = resolveStatement({lesson,statement})
  expect(changed).toMatchObject({mode:'linked',missing:0})
  expect(changed.text).not.toContain('шт..')
  for (const phrase of ['Сначала обсудите 42 детали.', 'Анна и Максим', '100 шт.', '16 шт.', '96 шт.', '0 мин', 'работает только Анна?']) {
    expect(changed.text).toContain(phrase)
  }
  expect(solve(lesson).answer).toBe('40 мин')
  lesson.workComparison!.facts.pop()
  expect(resolveStatement({lesson,statement}).missing).toBe(1)
  expect(solve(lesson).status).toBe('underdetermined')
})

it('keeps the previous classroom wording and describes a nonzero start after an edit',() => {
  const lesson = structuredClone(catalog.find(l => l.id === 'ege-work-together-difference-01')!)
  expect(withReleasedStatementWording(() => resolveStatement({lesson}).text)).toContain('В каждом случае работу начинают с нуля.')
  lesson.scene.initialStock = '1/4'
  const text = resolveStatement({lesson}).text
  expect(text).toContain('Перед началом работы уже выполнено 0,25')
  expect(text).toContain('оставшуюся работу')
  expect(text).not.toContain('с нуля')
})
