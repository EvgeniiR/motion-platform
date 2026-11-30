import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { catalog } from '../content/catalog'
import { withAppLocale } from '../i18n/locale'
import { q } from '../domain/rational'
import type { Simulation } from '../domain/simulation'
import Timeline from './Timeline'
import { EventPicker } from './EventPicker'
import { sceneTimeReading, sceneTimeTicks, sceneTimeUnit } from './labels'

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

it('shows the cursor event, the next or earlier visible group, and the boundary after the last switch', () => {
  const groups = [
    {time:q(0), labels:['Выезд']}, {time:q('10/3'), labels:['Привал Нади','Выезд Ильи']},
    {time:q(20), labels:['Этап 4 · Надя']}, {time:q(30), labels:['За пределами окна']},
  ]
  const window = {start:q(0), end:q(25)}
  function render(cursor: string, direction: 1 | -1 | null = null, start = '0') {
    return renderToStaticMarkup(<EventPicker groups={groups} window={{...window,start:q(start)}} time={q(cursor)}
      duration={q(30)} direction={direction} select={() => {}}/>)
  }
  expect(render('0')).toContain('<span>Сейчас · Выезд</span>')
  expect(render('1')).toContain('<span>Далее · 10/3 мин · Привал Нади +1</span>')
  expect(withAppLocale('en', () => render('1'))).toContain('<span>Next · 10/3 min · Привал Нади +1</span>')
  const simultaneous = render('10/3')
  expect(simultaneous).toContain('<span>События сейчас (2)</span>')
  expect(simultaneous).toContain('aria-current="time">10/3 мин · Привал Нади, Выезд Ильи')
  expect(render('20')).toContain('<span>Сейчас · Этап 4 · Надя</span>')
  expect(render('21')).toContain('<span>Последнее · 20 мин · Этап 4 · Надя</span>')
  expect(render('19', -1)).toContain('<span>Ранее · 10/3 мин · Привал Нади +1</span>')
  const zoom = render('12', -1, '10')
  expect(zoom).toContain('<span>Первое · 20 мин · Этап 4 · Надя</span>')
  expect(zoom).not.toContain('Привал Нади')
  expect(zoom).not.toContain('За пределами окна')
})

it('labels timed railway passages in seconds while leaving whole railway journeys in minutes', () => {
  const passage = catalog.find(lesson => lesson.id === 'train-pole-slowdown')!
  const trains = structuredClone(catalog.find(lesson => lesson.id === 'ege-rail-train-crossing-01')!)
  const rear = catalog.find(lesson => lesson.id === 'train-length-observation')!
  const journey = catalog.find(lesson => lesson.id === 'practice-route-rail-freight')!
  expect(sceneTimeUnit(passage)).toBe('s')
  expect(sceneTimeUnit(trains)).toBe('s')
  expect(sceneTimeUnit(rear)).toBe('s')
  expect(sceneTimeUnit(journey)).toBe('min')
  expect(sceneTimeReading('7/15', sceneTimeUnit(trains))).toBe('28 с')
  expect(withAppLocale('en', () => sceneTimeReading('7/15', sceneTimeUnit(trains)))).toBe('28 s')
  delete trains.relations
  expect(sceneTimeUnit(trains)).toBe('min')
})

it('keeps seconds for a seconds-based velocity question and days for a day-based order', () => {
  const braking = structuredClone(catalog.find(lesson => lesson.id === 'exercise-braking-time')!)
  const teams = catalog.find(lesson => lesson.id === 'exercise-team-transfer')!
  expect(sceneTimeUnit(braking)).toBe('s')
  expect(sceneTimeUnit(teams)).toBe('d')
  expect(sceneTimeTicks({start:q(0), end:q('2/15')}, 4, 's').map(time => sceneTimeReading(time, 's'))).toEqual(['0 с','2 с','4 с','6 с','8 с'])
  expect(sceneTimeReading('10080', 'd')).toBe('7 сут')
  braking.question = {kind:'graphSpeed',actorId:'actor-1',stageId:'phase-1'}
  expect(sceneTimeUnit(braking)).toBe('min')
})
