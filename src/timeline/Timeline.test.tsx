import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { q } from '../domain/rational'
import type { Simulation } from '../domain/simulation'
import Timeline from './Timeline'

it('names and groups only events supplied for classroom navigation', () => {
  const events = ['Лодка','Плот'].map(actorId => ({id:actorId, actorId, stageId:'start', time:q(30)}))
  const hiddenEvent = {id:'private', actorId:'Скрытый', stageId:'private', time:q(42)}
  const simulation: Simulation = {duration:q(150),extent:q(10),knots:[],unreached:[],events:[...events,hiddenEvent],
    stateAt:() => {throw Error('unneeded')}}
  const html = renderToStaticMarkup(<Timeline simulation={simulation} events={events} onTime={() => {}} eventLabel={e => 'Старт · ' + e.actorId} />)
  expect(html).toContain('30 мин · Старт · Лодка, Старт · Плот')
  expect(html).not.toContain('Скрытый')
  expect(renderToStaticMarkup(<Timeline simulation={simulation} onTime={() => {}} />)).not.toContain('mt-event-labels')
})
