import { describe, expect, it } from 'vitest'
import type { Actor, Lesson, Question, Scalar, Stage } from '../domain/model'
import { validateLesson } from '../domain/validation'
import { decodeLessonDocument } from '../library/storage'
import { createTaskSnapshot, decodeTaskSnapshot, openTaskCopy } from '../sharing/snapshot'
import { solve } from './solve'

const leg = (id: string, minutes: string, rate: Scalar): Stage => ({id, start:{kind:'time', minutes}, rate})
const actor = (id: string, initial: Scalar, ...stages: Stage[]): Actor =>
  ({id, name:id, initial, stages, color:'#123', glyph:'runner'})
const arrival = (markId: string, ordinal = 1, afterMinutes = '0'): Question =>
  ({kind:'arrival', actorId:'a', markId, ordinal, afterMinutes})
const apart = (separation: Scalar, ordinal = 1, afterMinutes = '0'): Extract<Question, {kind:'firstCoincidence'}> =>
  ({kind:'firstCoincidence', firstId:'a', secondId:'b', afterMinutes, ordinal, separation})

function trip(question: Question): Lesson {
  return {id:'trip', title:'Route', parameters:[
    {id:'out', unit:'km/h', given:true, value:'12', label:'v'},
    {id:'back', unit:'km/h', given:true, value:'-15', label:'w'},
  ], question, scene:{
    environment:'road', unit:'m', period:'hour', extent:'7000', duration:'10',
    landmarks:[{id:'start', at:'1000', label:'Старт'}, {id:'mark', at:'4000', label:'Школа'}, {id:'stop', at:'6000', label:'Парк'}],
    actors:[actor('a','1000',leg('out','0',{param:'out'}),leg('rest','25','0'),leg('back','40',{param:'back'}))],
  }}
}

function pair(question: Question): Lesson {
  const lesson = trip(question)
  Object.assign(lesson.scene, {unit:'km', extent:'2', actors:[
    actor('a','0'), actor('b','-2',leg('east','0','12'), leg('west','20','-6')),
  ]})
  return lesson
}

function rows(lesson: Lesson) {
  const {evidence} = solve(lesson)
  expect(evidence?.kind).toBe('route')
  if (evidence?.kind === 'route') return evidence.rows.map(({minutes,value}) => [minutes,value])
}

describe('landmark contacts on a route', () => {
  it('counts arrivals, returns, a turn and a dwell strictly after the cutoff', () => {
    const lesson = trip(arrival('mark'))
    // An unrelated change during the stop splits the solver interval.
    lesson.scene.actors.push(actor('b','0',leg('split','30','50')))
    for (const [mark, n, cutoff, answer] of [
      ['mark', 1, '0', '15'], ['mark', 2, '0', '48'], ['mark', 1, '15', '48'],
      ['stop', 1, '0', '25'], ['start', 1, '0', '60'],
    ] as const) {
      lesson.question = arrival(mark, n, cutoff)
      expect(solve(lesson)).toMatchObject({status:'solved', answer:answer + ' мин от начала', moment:{minutes:answer,markId:mark}})
    }
    for (const [n, cutoff] of [[2,'0'],[1,'25'],[1,'30'],[1,'40']] as const) {
      lesson.question = arrival('stop', n, cutoff)
      expect(solve(lesson).status).toBe('unreachable')
    }
    lesson.scene.actors[0].stages.splice(1,1)
    lesson.scene.landmarks[2].at = '9000'
    lesson.question = arrival('stop')
    expect(solve(lesson).moment?.minutes).toBe('40')
    lesson.question = arrival('stop', 2)
    expect(solve(lesson).status).toBe('unreachable')
  })

  it('draws signed offsets only through the proved contact and uses the geometric rail endpoint', () => {
    const lesson = trip(arrival('mark',2))
    lesson.scene.environment = 'rail'
    Object.assign(lesson.scene.actors[0], {glyph:'train',length:'1500'})
    expect(rows(lesson)).toEqual([['0','-3000'],['15','0'],['25','2000'],['40','2000'],['48','0']])
    expect(solve(lesson).steps[0].body).toContain('правый конец')
  })

  it('does not count initial occupation, prolonged docking or departure as arrivals', () => {
    const lesson = trip(arrival('start'))
    lesson.scene.actors[0].stages = [leg('stationary','0','0'),leg('depart','50','2')]
    expect(solve(lesson).status).toBe('unreachable')
    lesson.scene.actors[0].stages.push(leg('return','55','-2'))
    expect(solve(lesson).answer).toBe('60 мин от начала')
  })
})

describe('path from the absolute shore velocities', () => {
  it('distinguishes path from coordinate, including zero and times beyond playback', () => {
    const lesson = trip({kind:'distance', actorId:'a', minutes:'60'})
    expect(solve(lesson)).toMatchObject({status:'solved',answer:'10000 м',moment:{minutes:'60'}})
    expect(rows(lesson)).toEqual([['0','0'],['25','5000'],['40','5000'],['60','10000']])
    lesson.question = {kind:'position',actorId:'a',minutes:'60'}
    expect(solve(lesson).answer).toBe('1000 м')
    lesson.question = {kind:'distance',actorId:'a',minutes:'0'}
    expect(rows(lesson)).toEqual([['0','0']])
    expect(solve(lesson).answer).toBe('0 м')
  })

  it('counts drift, a moored interval, and upstream motion exactly once', () => {
    const lesson = trip({kind:'distance',actorId:'a',minutes:'50'})
    Object.assign(lesson.scene, {environment:'river', unit:'km', current:'3'})
    lesson.scene.actors[0].stages = [leg('float','0','0'),{...leg('dock','10','0'),docked:true},leg('up','30','-9')]
    expect(rows(lesson)).toEqual([['0','0'],['10','1/2'],['30','1/2'],['50','5/2']])
    expect(solve(lesson).answer).toBe('2,5 км')
  })

  it('cannot infer the path from a private trial speed', () => {
    const lesson = trip({kind:'distance',actorId:'a',minutes:'12'})
    lesson.parameters[0].given = false
    expect(solve(lesson)).toMatchObject({status:'underdetermined'})
    expect(solve(lesson).evidence).toBeUndefined()
  })
})

describe('linear separation', () => {
  it('orders both signed roots on each leg and marks all zero-crossings on the distance graph', () => {
    const lesson = pair(apart('1',4))
    expect(rows(lesson)).toEqual([
      ['0','2'],['5','1'],['10','0'],['15','1'],['20','2'],['30','1'],['40','0'],['50','1'],
    ])
    for (const [ordinal, expected] of ['5','15','30','50'].entries()) {
      lesson.question = apart('1',ordinal + 1)
      expect(solve(lesson).moment?.minutes).toBe(expected)
    }
    lesson.question = apart('2',1)
    expect(solve(lesson).moment?.minutes).toBe('20')
    lesson.question = apart('2',2)
    expect(solve(lesson).moment?.minutes).toBe('60')
    lesson.question = apart('1',2,'15')
    expect(solve(lesson).moment?.minutes).toBe('50')
    lesson.question = apart('50')
    expect(solve(lesson).moment?.minutes).toBe('540')
  })

  it('distinguishes the onset of a continuous target gap from a nonexistent next instant', () => {
    const lesson = pair(apart('2'))
    lesson.scene.actors[1].stages[1].rate = '0'
    expect(solve(lesson).moment?.minutes).toBe('20')
    for (const question of [apart('2',2), apart('2',1,'20'), apart('2',1,'27')]) {
      lesson.question = question
      expect(solve(lesson)).toMatchObject({status:'unreachable',answer:expect.stringContaining('не существует')})
    }
  })

  it('proves relative distance and elapsed time with an unknown common speed and mixed units', () => {
    const lesson = pair(apart({param:'gap'}))
    const v = {param:'v'}
    lesson.parameters = [
      {id:'v',label:'v',unit:'km/h',given:false,domain:{min:'0',minExclusive:true},
        get value(): string {throw new Error('The private sample was accessed')}},
      {id:'gap',label:'d',unit:'m',given:true,value:'450'},
    ]
    lesson.scene.actors = [actor('a','0',leg('a0','0',v)),actor('b','0',leg('b0','0',{op:'add',left:v,right:'9/4'}))]
    expect(solve(lesson)).toMatchObject({status:'solved',answer:'12 мин от начала',evidence:{quantity:'separation',target:'9/20'}})
    expect(rows(lesson)).toEqual([['0','0'],['12','9/20']])
    lesson.question = {kind:'separation',firstId:'a',secondId:'b',minutes:'8'}
    expect(solve(lesson)).toMatchObject({status:'solved',answer:'0,3 км'})
    expect(rows(lesson)).toEqual([['0','0'],['8','3/10']])
  })

  it('can prove the final separation even when intermediate positions and separations vary', () => {
    const lesson = pair({kind:'separation',firstId:'a',secondId:'b',minutes:'20'})
    const v = {param:'v'}
    lesson.parameters.push({id:'v',label:'v',unit:'km/h',given:false,value:'123'})
    lesson.scene.actors[1].stages = [leg('up','0',v),leg('down','10',{op:'mul',left:v,right:'-1'})]
    expect(solve(lesson)).toMatchObject({status:'solved',answer:'2 км'})
    expect(solve(lesson).evidence).toBeUndefined()
  })
})

describe('typed question validation and persistence', () => {
  it('round-trips every route question through device and public copies', () => {
    for (const question of [arrival('mark',2), apart('1',4), {kind:'distance',actorId:'a',minutes:'6'},
      {kind:'separation',firstId:'a',secondId:'b',minutes:'7'}] satisfies Question[]) {
      const lesson = pair(question)
      const doc = decodeLessonDocument({version:2, lesson, notes:[]})
      const copy = openTaskCopy(decodeTaskSnapshot(createTaskSnapshot(doc)))
      expect(copy.lesson.question).toEqual(question)
      expect(solve(copy.lesson)).toEqual(solve(doc.lesson))
    }
  })

  it('validates units, nonnegative times, references, distinct actors, ordinals and environments', () => {
    const lesson = pair(arrival('mark'))
    for (const question of [arrival('deleted'), arrival('mark',0), arrival('mark',1,'-1'), apart('-1'),
      {...apart('1'), secondId:'a'},
      {kind:'distance',actorId:'a',minutes:{param:'out'}}, {kind:'distance',actorId:'missing',minutes:'1'},
      {kind:'separation',firstId:'a',secondId:'a',minutes:'5'}] satisfies Question[]) {
      lesson.question = question
      expect(() => validateLesson(lesson)).toThrow()
    }
    for (const environment of ['ring','clock','tank','work'] as const) {
      lesson.scene.environment = environment
      for (const question of [arrival('mark'), {kind:'distance',actorId:'a',minutes:'3'},
        {kind:'separation',firstId:'a',secondId:'b',minutes:'0'}] satisfies Question[]) {
        lesson.question = question
        expect(() => validateLesson(lesson)).toThrow(/environment/)
      }
    }
  })
})
