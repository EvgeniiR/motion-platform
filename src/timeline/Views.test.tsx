import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import type { Lesson } from '../domain/model'
import { withAppLocale } from '../i18n/locale'
import { q } from '../domain/rational'
import type { Frame, Simulation } from '../domain/simulation'
import Views from './Views'

const lesson: Lesson = {
  id: 'given', title: 'Наблюдение', parameters: [],
  scene: {environment: 'road', unit: 'km', period: 'hour', extent: '20', duration: '10', landmarks: [],
    actors: [{id: 'a', name: 'А', initial: '0', color: '#116b64', glyph: 'car', stages: []}]},
  question: {kind: 'position', actorId: 'a', minutes: '2'},
  observations: [{id: 'dot', quantity: {kind: 'position', actorId: 'a'}, minutes: '1/3', value: '7/11'}],
}
const frame: Frame = {time: q(2), actors: [{id:'a', position:q(98765), distance:q(98765), rate:q(123)}]}

it.each(['graph','table'] as const)('shows only independent givens in the concealed %s', mode => {
  const stateAt = vi.fn(() => { throw new Error('Concealed graph and table must not sample the model') })
  const simulation: Simulation = {duration: q(10), extent:q(20), events: [], knots: [q(0),q(10)], unreached: [], stateAt}
  const html = renderToStaticMarkup(<Views lesson={lesson} simulation={simulation} frame={frame} onSeek={() => {}}
    mode={mode} showMeasurements={false} onRecord={() => {}} />)
  expect(html).toContain('7/11')
  expect(html).toContain('1/3')
  expect(html).not.toContain('98765')
  expect(html).not.toContain('Записать наблюдение')
  expect(stateAt).not.toHaveBeenCalled()
})

it('localizes the measurement graph while preserving the authored participant name', () => {
  const simulation: Simulation = {duration:q(10), extent:q(20), events:[], knots:[], unreached:[], stateAt:() => frame}
  const html = withAppLocale('en', () => renderToStaticMarkup(<Views lesson={lesson} simulation={simulation} frame={frame}
    mode="graph" onSeek={() => {}} />))
  expect(html).toContain('aria-label="Motion graph"')
  expect(html).toContain('Time, min')
  expect(html).toContain('Position')
  expect(html).toContain('А · 98,765 km')
})

it.each([['0','items'], ['1','item'], ['6','items']])('shows the work total with its count unit at %s', (amount,unit) => {
  const work: Lesson = {...lesson, scene:{...lesson.scene, environment:'work', unit:'шт.'}}
  const measured: Frame = {...frame, stock:q(amount)}
  const simulation: Simulation = {duration:q(10), extent:q(20), events:[], knots:[], unreached:[], stateAt:() => measured}
  const html = withAppLocale('en', () => renderToStaticMarkup(<Views lesson={work} simulation={simulation} frame={measured}
    mode="graph" onSeek={() => {}} />))
  expect(html).toContain('Work completed together · ' + amount + ' ' + unit + '"')
})
