import { expect, it } from 'vitest'
import { catalog } from '../content/catalog'
import { compileScene } from '../domain/simulation'
import type { Lesson } from '../domain/model'
import { q } from '../domain/rational'
import { resolveScene } from '../solver/sceneInference'
import { presentScene } from '../app/scenePresentation'
import { statedStageEvents } from './statedEvents'
import { statedReadings } from './statedReadings'
import { statedReadingReferences } from './calculatedReadings'

function source(id: string) {
  return structuredClone(catalog.find(lesson => lesson.id === id)!)
}
function readings(lesson: Lesson) {
  const proof = resolveScene(lesson)
  const view = presentScene(lesson,proof,false)
  return statedReadings(lesson,view.simulation,undefined,proof.kind === 'absolute')
}
it('places the measured return on the clock with the original units and keeps the mill untimed', () => {
  const lesson = source('river-current-from-return')
  const duration = lesson.parameters.find(p => p.id === 'voyage')!
  Object.assign(duration,{value:'91/15', unit:'h'})
  const given = readings(lesson)
  expect(given.events.map(e => [e.stageId,e.time.toString()])).toEqual([['depart','0'],['arrive-home','364']])
  expect(given.points.map(p => [p.minutes,p.value])).toEqual([['0','0'],['364','0']])
  expect(given.marks.map(m => [m.label,m.value.toString()])).toEqual([['Набережная','0'],['Мельница','36']])
  expect(given.eventNotes[0]).toContain('91/15 ч')
  duration.value = '17/3'
  expect(readings(lesson).points.at(-1)?.minutes).toBe('340')
})

it('anchors a stated completion in days to the exact minute on its trial clock', () => {
  const lesson = source('work-compared-machinists')
  lesson.scene.period = 'day'
  const joint = lesson.workComparison!.facts.find(fact => fact.kind === 'completion')!
  joint.unit = 'd'
  joint.value = '1/2'
  const proof = resolveScene(lesson, 'together')
  if (proof.kind !== 'absolute') throw new Error(proof.kind)
  const givens = statedReadings(lesson, proof.simulation, 'together')
  expect(givens.points).toContainEqual(expect.objectContaining({quantity:{kind:'stock'}, minutes:'720', value:'96'}))
})

it('keeps an event-relative path as a stated distance until the corresponding clock time is anchored', () => {
  const lesson = source('river-boat-from-raft')
  const initial = readings(lesson)
  expect(initial.eventNotes[0]).toContain('11 км')
  expect(initial.statedDistances.map(value => value.toString())).toEqual(['11'])
  expect(initial.points.some(p => p.quantity.kind === 'distance')).toBe(false)
  expect(initial.events.map(e => e.time.toString())).toEqual(['0','30'])
  lesson.eventFacts!.push({id:'clock',kind:'elapsed',fromStageId:'launch-raft',toStageId:'arrive-home',minutes:'330'})
  const given = readings(lesson)
  expect(given.points).toEqual(expect.arrayContaining([
    expect.objectContaining({minutes:'330',quantity:{kind:'distance',actorId:'raft'},value:'11'}),
    expect.objectContaining({minutes:'330',quantity:{kind:'position',actorId:'boat'},value:'0'}),
  ]))
})

it('keeps the measured path to an encounter without plotting its complementary coordinate', () => {
  const lesson = source('fipi-mr2026-basic-20.3')
  const given = readings(lesson)
  expect(given.calculatedMarks.has('meet')).toBe(true)
  expect(given.marks.map(mark => mark.value.toString())).toEqual(['0','320'])
  expect(given.points).toContainEqual(expect.objectContaining({minutes:'120',quantity:{kind:'distance',actorId:'b-car'},value:'170'}))
  expect(given.points.some(point => point.quantity.kind === 'position' && point.minutes === '120')).toBe(false)
})

it('separates a calculated rate from a signed given and an explicitly linked rate', () => {
  const lesson = source('fipi-mr2026-basic-20.3')
  const proof = resolveScene(lesson)
  const {simulation} = presentScene(lesson, proof, false)
  const rate = (references?: ReturnType<typeof statedReadingReferences>) =>
    statedReadings(lesson, simulation, undefined, true, undefined, references).actor('b-car',q(0))?.commandedRate
  expect(rate()).toBeUndefined()
  const references = statedReadingReferences({version:1,nodes:[{id:'reference',kind:'reference',
    reference:{kind:'stage',actorId:'b-car',stageId:'b-start',field:'rate',absolute:true}}]})
  expect(rate(references)).toMatch(/[-−]85/u)
  const knownSpeed = readings(source('fipi-mr2026-basic-20.4')).actor('b-car',q(60))
  expect(knownSpeed?.commandedRate).toMatch(/[-−]90/u)
})

it('records the reached train coordinate for the observed actor, not for the participant changing stage', () => {
  const lesson = source('train-bridge')
  const train = lesson.scene.actors[0]
  const mark = lesson.scene.landmarks.find(m => m.role === 'bridgeStart')!
  const watcher = {id:'witness',name:'Наблюдатель',glyph:'runner' as const,color:'#123456',initial:'0',
    stages:[{id:'flag',rate:'0',start:{kind:'reaches' as const,actorId:train.id,markId:mark.id}}]}
  lesson.scene.actors.push(watcher)
  const sim = compileScene(lesson)
  const arrival = sim.events.find(e => e.stageId === 'flag')!.time.toString()
  lesson.eventFacts = [{id:'check',kind:'elapsed',fromStageId:train.stages[0].id,toStageId:'flag',minutes:arrival}]
  const given = statedReadings(lesson,sim)
  expect(given.points).toContainEqual(expect.objectContaining({minutes:arrival,quantity:{kind:'position',actorId:train.id},value:sim.stateAt(arrival).actors[0].position.toString()}))
  expect(given.points.some(p => p.quantity.kind === 'leftEnd')).toBe(false)
  expect(given.eventLabels.get('flag')).toContain('Правый конец поезда')
})


it('anchors intervals in reverse without reading an unknown scheduled time', () => {
  const lesson = source('river-current-from-return')
  lesson.parameters = [{id:'start',label:'t',unit:'min',value:'10',given:false}]
  const actor = lesson.scene.actors[0]
  lesson.scene = {...lesson.scene,current:'0',extent:'36',landmarks:[],actors:[{...actor,stages:[
    {id:'a',start:{kind:'time',minutes:{param:'start'}},rate:'0'},
    {id:'b',start:{kind:'afterPrevious',minutes:'10'},rate:'0'},
    {id:'c',start:{kind:'time',minutes:'40'},rate:'0'},
  ]}]}
  lesson.question = {kind:'custom',text:'Когда началась стоянка?'}
  lesson.eventFacts = [{id:'elapsed',kind:'elapsed',fromStageId:'b',toStageId:'c',minutes:'20'}]
  const sim = compileScene(lesson)
  expect(statedStageEvents(lesson,sim).map(e => e.time.toString())).toEqual(['10','20','40'])
  lesson.eventFacts = []
  expect(statedStageEvents(lesson,sim).map(e => e.time.toString())).toEqual(['40'])
})
