import {renderToStaticMarkup} from 'react-dom/server'
import {afterEach,expect,it} from 'vitest'
import {catalog} from '../content/catalog'
import {displayLesson} from '../content/builtinLocale'
import {setAppLocale} from '../i18n/locale'
import {analyzeWorkComparison} from '../solver/workComparison'
import {WorkComparisonFigure} from './WorkComparisonFigure'

afterEach(() => setAppLocale('ru'))

it.each(['ru','en'] as const)('constructs the curve from the joint time and gap before checking the remaining batch in %s',locale => {
  setAppLocale(locale)
  const lesson = structuredClone(displayLesson(catalog.find(l => l.id === 'work-compared-machinists')!))
  lesson.scene.actors[1].name = 'M+'
  const result = analyzeWorkComparison(lesson)
  const graph = renderToStaticMarkup(<WorkComparisonFigure lesson={lesson} analysis={result} method="graph"/>)
  expect(graph).toContain('84')
  expect(graph).toContain('20/(t + 42)')
  expect(graph).toContain('5/7 + 2/7 = 1')
  expect(graph).toContain('M+')
  expect(graph.indexOf('20/(t + 42)')).toBeLessThan(graph.indexOf('<svg'))
  expect(graph.indexOf('<svg')).toBeLessThan(graph.indexOf('t = 28'))
  expect(graph).not.toContain('data-work-run')
})

it.each(['table','graph'] as const)('uses the shorter trial formula in the search bounds for the %s',method => {
  const lesson = catalog.find(l => l.id === 'practice-flow-cistern-time-gap')!
  const comparison = renderToStaticMarkup(<WorkComparisonFigure lesson={lesson} analysis={analyzeWorkComparison(lesson)} method={method}/>)
  expect(comparison).toContain('При t = 6 доля 6/t уже равна 1.')
  expect(comparison).toContain('При t = 12 доля 6/t равна половине, а доля 6/(t + 5) — не больше половины.')
  expect(comparison).toContain('0,6 + 0,4 = 1')
})

it('constructs an unmeasured inlet line by subtracting increases over equal times',() => {
  const lesson = structuredClone(catalog.find(l => l.id === 'tank-compared-inlets')!)
  lesson.scene.initialStock = '20'
  const graph = renderToStaticMarkup(<WorkComparisonFigure lesson={lesson} analysis={analyzeWorkComparison(lesson)} method="graph"/>)
  expect(graph).toContain('50 − 31,25 = 18,75')
  expect(graph).toContain('(15; 38,75)')
  expect(graph.indexOf('(15; 38,75)')).toBeLessThan(graph.indexOf('<svg'))
})

it('derives an exact noninteger crossing that falls between plotted samples',() => {
  const lesson = structuredClone(catalog.find(l => l.id === 'work-compared-machinists')!)
  const facts = lesson.workComparison!.facts
  facts.find(f => f.kind === 'completion')!.value = '21/20'
  facts.find(f => f.kind === 'difference')!.value = '2'
  const analysis = analyzeWorkComparison(lesson)
  expect(analysis.durations.first?.toString()).toBe('3/2')
  const graph = renderToStaticMarkup(<WorkComparisonFigure lesson={lesson} analysis={analysis} method="graph"/>)
  expect(graph).toContain('Искомое время лежит между этими значениями')
  expect(graph).toContain('10t² − t − 21 = 0')
  expect(graph.indexOf('10t² − t − 21 = 0')).toBeGreaterThan(graph.indexOf('<svg'))
  expect(graph).toContain('t = 1,5')
})
