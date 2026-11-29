import {expect, it} from 'vitest'
import {waterScenarios} from '../content/taskbook/waterScenarios'
import {generateStatement, generateStatementQuestion} from '../content/statement'
import {decodeLessonDocument} from '../library/storage'
import {openTaskCopy, createTaskSnapshot} from '../sharing/snapshot'
import {solve} from '../solver/solve'
import {routeTrialGroups} from './routeTrials'
import type {Lesson, Question} from './model'
import {compileScene} from './simulation'

function river(): Lesson {
  return {id:'teacher-river', title:'Опыт учителя', parameters:[],
    scene:{environment:'river', current:'0', period:'minute', unit:'m', extent:'20', duration:'10',
      landmarks:[{id:'pier', label:'Мост', at:'4'}],
      actors:[
        {id:'boat', name:'Катер', current:'0', glyph:'boat', initial:'0',color:'#113355',
          stages:[{id:'start', start:{kind:'time',minutes:'0'}, rate:'2'}]},
        {id:'raft', name:'Плот', current:'-2', glyph:'raft', initial:'8',color:'#663333',
          stages:[{id:'release',start:{kind:'time',minutes:'0'},rate:'0'}]},
      ]}, question:{kind:'position',actorId:'raft', minutes:'2'}}
}

it('rejects a physical encounter or separation across distinct runs, including two equal local currents', () => {
  const lesson = river()
  const pair = {firstId:'boat',secondId:'raft'}
  const questions: Question[] = [
    {kind:'catch',...pair, afterStageId:'release'}, {kind:'catch',...pair, afterStageId:'release',answerQuantity:'position'},
    {kind:'firstCoincidence',...pair,afterMinutes:'0'}, {kind:'firstCoincidence',...pair,afterMinutes:'0',separation:'4'},
    {kind:'separation',...pair,minutes:'2'},
  ]
  for (const current of ['-2','0']) {
    lesson.scene.actors[1].current = current
    for (const question of questions) {
      const invalid = {...lesson,question}
      expect(solve(invalid).status).toBe('inconsistent')
      expect(generateStatementQuestion(invalid)).toContain('одного опыта')
      expect(() => decodeLessonDocument({version:9,lesson:invalid,notes:[]})).toThrow(/experiment/)
    }
  }
  const snapshot = createTaskSnapshot({version:9,lesson,notes:[]})
  expect(() => openTaskCopy({...snapshot, lesson:{...snapshot.lesson, question:questions[0]}})).toThrow()
})

it('keeps cooperative actors in the common river and excludes foreign stage anchors and commands', () => {
  const lesson = river()
  const [first, second] = lesson.scene.actors
  delete first.current
  delete second.current
  second.stages[0].rate = '-2'
  lesson.scene.actors.unshift({id:'season',name:'Опыт летом',current:'0',glyph:'boat',color:'#338844',initial:'0',
    stages:[{id:'summer-start',start:{kind:'time',minutes:'0'},rate:'1'}]})
  lesson.question = {kind:'catch',firstId:first.id,secondId:second.id,afterStageId:'release',answerQuantity:'position'}
  expect(routeTrialGroups(lesson.scene)[0].map(a => a.id)).toEqual(['boat','raft'])
  expect(solve(lesson).answer).toBe('4 м')
  lesson.question.afterStageId = 'summer-start'
  expect(solve(lesson).status).toBe('inconsistent')
  lesson.question = {kind:'position',actorId:second.id,minutes:'2'}
  for (const start of [{kind:'distance',actorId:'season',distance:'4'}, {kind:'reaches',actorId:'season',markId:'pier'}] as const) {
    first.stages.push({id:'invalid-cause',start,rate:'0'})
    expect(() => compileScene(lesson)).toThrow(/experiment/)
    first.stages.pop()
  }
  first.stages.push({id:'valid-cause',start:{kind:'reaches',actorId:second.id,markId:'pier'},rate:'0'})
  expect(compileScene(lesson).stateAt('2').actors.find(a => a.id === first.id)?.rate.toString()).toBe('0')
  lesson.eventFacts = [{id:'time-comparison',kind:'elapsed',fromStageId:'summer-start',toStageId:'valid-cause',minutes:'2'}]
  expect(solve(lesson).answer).toBe('4 м')
})

it('retains the seasonal single-participant questions and declines a cross-season gap', () => {
  const lesson = waterScenarios[0].build()
  const pair = {firstId:'spring', secondId:'summer'}
  expect(solve({...lesson,question:{kind:'separation',...pair,minutes:'30'}}).status).toBe('inconsistent')
  expect(solve({...lesson,question:{kind:'firstCoincidence',...pair,afterMinutes:'0'}}).status).toBe('inconsistent')
  for (const [actorId, answer] of [['spring','6 км'],['summer','3 км']])
    expect(solve({...lesson,question:{kind:'position',actorId,minutes:'60'}}).answer).toBe(answer)
})

it('allows paired journeys within a named trial and compares elapsed times across different trials', () => {
  const lesson = river()
  lesson.scene.environment = 'road'
  lesson.scene.actors.forEach(actor => {delete actor.current; actor.trialId = 'Первый заезд'})
  const [boat, raft] = lesson.scene.actors
  raft.stages[0].rate = '-2'
  lesson.scene.actors.push({...boat,id:'again',trialId:'Второй заезд',
    stages:[{id:'again-start', start:{kind:'time',minutes:'2'}, rate:'1'}]})
  const question = {kind:'catch',firstId:boat.id,secondId:raft.id,afterStageId:'release',answerQuantity:'position'} as const
  lesson.eventFacts = [{id:'offset',kind:'elapsed',fromStageId:'release',toStageId:'again-start',minutes:'2'}]
  const condition = generateStatement({...lesson,question})
  expect(condition).toContain('Время в каждом опыте отсчитывают от его собственного начала')
  expect(condition).toContain('Состав опыта «Первый заезд» — «Катер», «Плот»')
  expect(solve({...lesson,question}).answer).toBe('4 м')
  expect(solve({...lesson,question:{...question,secondId:'again'}}).status).toBe('inconsistent')
  expect(solve({...lesson,question:{...question,afterStageId:'again-start'}}).status).toBe('inconsistent')
})

it('prevents contact questions about independent orders while keeping their individual progress', () => {
  const lesson: Lesson = {id:'orders',title:'Два заказа',parameters:[],scene:{environment:'work',independentStocks:true,
    unit:'item', period:'minute',extent:'40',duration:'5',landmarks:[],
    actors:['one','two'].map(id => ({id,name:id,glyph:'worker',initial:'0',color:'#112233',
      stages:[{id:id+'-start',start:{kind:'time',minutes:'0'},rate:'1'}]}))},
    question:{kind:'firstCoincidence',firstId:'one',secondId:'two',afterMinutes:'0'}}
  expect(solve(lesson).status).toBe('inconsistent')
  expect(() => compileScene(lesson)).toThrow(/experiment/)
  expect(solve({...lesson,question:{kind:'position',actorId:'one',minutes:'2'}}).answer).toBe('2 шт.')
})
