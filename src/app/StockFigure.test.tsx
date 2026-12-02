import {renderToStaticMarkup} from 'react-dom/server'
import {setAppLocale} from '../i18n/locale'
import {afterEach,expect,it} from 'vitest'
import {catalog} from '../content/catalog'
import {solve} from '../solver/solve'
import {StockFigure} from './StockFigure'

function figure(id:string, method:'table'|'graph') {
  const lesson = catalog.find(entry => entry.id === id)!
  const result = solve(lesson)
  if (result.evidence?.kind !== 'stock') throw new Error('Expected a staged stock proof')
  return renderToStaticMarkup(<StockFigure evidence={result.evidence} steps={result.steps} method={method} duration={lesson.scene.duration}/>)
}

it('shows the amount to remove when the target is an empty tank',() => {
  const table = figure('tank-fill-and-drain','table')
  expect(table).toContain('<td>40</td><td>40</td>')
  expect(table).toContain('Осталось слить 40 л.')
  expect(table).toContain('Подача прекращена')
  expect(table).toContain('Слив воды')
  expect(table).toContain('24 ÷ 8 = 3 мин')
  expect(table).not.toContain('<td>-40</td>')
})

it('reads the workshop chart in hours while keeping timeline row IDs in minutes',() => {
  const id = 'ege-work-stagger-04'
  expect(figure(id,'table')).toContain('data-time="150"')
  const graph = figure(id,'graph')
  expect(graph).toContain('Время, ч')
  expect(graph).toContain('0,5 + 2 = 2,5 ч')
})

it('draws a daily work chart using days and converts its result to the requested answer unit', () => {
  const lesson = structuredClone(catalog.find(entry => entry.id === 'shared-order')!)
  lesson.parameters = []
  lesson.scene = {...lesson.scene, period:'day', extent:'10', duration:'8640', initialStock:'0',
    actors:[{...lesson.scene.actors[0], initial:'0', stages:[{id:'shift',start:{kind:'time',minutes:'0'},rate:'2'}]}]}
  lesson.question = {kind:'stockTarget', target:'10', answerUnit:'h'}
  const result = solve(lesson)
  if (result.evidence?.kind !== 'stock') throw new Error('Expected a daily work graph')
  const graph = renderToStaticMarkup(<StockFigure evidence={result.evidence} steps={result.steps} method="graph" duration={lesson.scene.duration}/>)
  expect(graph).toContain('Время, сут')
  expect(graph).toContain('5 сут = 120 ч')
  expect(graph).toContain('data-knot-time="5"')
})

it('constructs the final workshop line from an independent rate before reading off the answer',() => {
  const graph = figure('shared-order','graph')
  expect(graph).toContain('через (3; 22)')
  expect(graph.indexOf('6 + 4 = 10')).toBeLessThan(graph.indexOf('<svg'))
  expect(graph).not.toContain('шт..')
  expect(figure('shared-order','table')).toContain('Осталось выполнить, шт.')
})

it.each(['graph','table'] as const)('labels the joint clock in the paired-trial %s',method => {
  const tank = figure('practice-flow-paired-pump-tests',method)
  expect(tank).toContain('Все три трубы открыты одновременно')
  expect(tank).toContain('Время отсчитываем от начала этого опыта.')
  const work = figure('ege-work-pairs-01',method)
  expect(work).toContain('В трёх отдельных опытах')
  expect(work).toContain('9,6 ч = 576 мин')
})

it.each(['graph','table'] as const)('includes the measurements that prove the combined flow in the %s',method => {
  const pond = figure('practice-flow-rock-pool',method)
  expect(pond).toContain('420 ÷ 20 = 21')
  expect(pond).toContain('420 ÷ 30 = 14')
  expect(pond).toContain('420 ÷ 60 = 7')
  expect(pond).toContain('21 + 14 + 7 = 42')
})

afterEach(() => setAppLocale('ru'))
it.each(['table','graph'] as const)('connects chart hours to elapsed minutes in the %s conclusion',method => {
  expect(figure('shared-order',method)).toContain('5,6 ч = 336 мин')
  expect(figure('ege-work-stagger-04',method)).toContain('присоединяется к работе с производительностью 24 шт./ч')
  setAppLocale('en')
  expect(figure('shared-order',method)).toContain('5.6 h = 336 min')
  expect(figure('shared-order',method)).toContain('Work remaining: 36 items.')
  expect(figure('ege-work-solo-to-together-01',method)).not.toContain('1 jobs')
})
