import { describe, expect, it } from 'vitest'
import { catalog } from '../content/catalog'
import type { Lesson, Scalar } from '../domain/model'
import { solve } from '../solver/solve'
import { resolveScene } from '../solver/sceneInference'
import { extendForProof } from './proofPlayback'

function example(id: string) { return structuredClone(catalog.find(lesson => lesson.id === id)!) }

describe('replaying proof moments from the authored premises', () => {
  it('extends a clock only for display and reaches its exact tenth overlap', () => {
    const lesson = example('clock-hands')
    lesson.scene.actors[0].initial = '95/2'
    lesson.scene.actors[1].initial = '210'
    if (lesson.question.kind !== 'firstCoincidence') throw Error()
    lesson.question.ordinal = 10
    const result = solve(lesson)
    expect(result.moment).toEqual({minutes:'625', caption:'Совпадение № 10'})
    const source = extendForProof(lesson,result.moment!.minutes)
    const view = resolveScene(source)
    if (view.kind !== 'absolute') throw Error()
    const [hour,minute] = view.simulation.stateAt('625').actors
    expect(hour.position.mod(360).toString()).toBe(minute.position.mod(360).toString())
    expect(lesson.scene.duration).toBe('90')
    expect(extendForProof(lesson,'80')).toBe(lesson)
  })

  it('re-resolves relative motion through a rate change beyond the authored horizon', () => {
    const free: Scalar = {param:'v'}
    const plus = (rate:string): Scalar => ({op:'add', left:free, right:rate})
    const lesson: Lesson = {id:'ring',title:'Ring',parameters:[{id:'v',label:'u',unit:'m/min',given:false,value:'8'}],
      scene:{environment:'ring',extent:'20',duration:'2',unit:'m',period:'minute',landmarks:[],actors:[
        {id:'a',name:'A',glyph:'runner',color:'red',initial:'0',stages:[{id:'a0',start:{kind:'time',minutes:'0'},rate:free}]},
        {id:'b',name:'B',glyph:'runner',color:'blue',initial:'0',stages:[
          {id:'b0',start:{kind:'time',minutes:'0'},rate:plus('1')},{id:'b1',start:{kind:'time',minutes:'4'},rate:plus('4')},
        ]},
      ]},
      question:{kind:'firstCoincidence',firstId:'a',secondId:'b',afterMinutes:'0'},
    }
    const target = solve(lesson).moment!
    expect(target.minutes).toBe('8')
    const result = resolveScene(extendForProof(lesson,target.minutes))
    if (result.kind !== 'relative') throw Error()
    const before = result.simulation.stateAt('3').actors
    expect(before[1].position.sub(before[0].position).toString()).toBe('3')
    const arrival = result.simulation.stateAt('8').actors
    expect(arrival[1].position.sub(arrival[0].position).toString()).toBe('20')
    expect(lesson.scene.duration).toBe('2')
  })

  it('points entry and clearance at the same selected bridge landmark without changing its role', () => {
    const lesson = example('train-bridge')
    lesson.question = {kind:'trainPassage',actorId:'train',entryMarkId:'entry',exitMarkId:'entry'}
    const result = solve(lesson)
    const evidence = result.evidence
    if (evidence?.kind !== 'trainPassage') throw Error()
    expect(evidence.entryMoment).toEqual({minutes:'0', markId:'entry',caption:'Поезд достиг отметки «Начало моста»'})
    expect(result.moment).toEqual({minutes:'3/10',markId:'entry',caption:'Поезд освободил отметку «Начало моста»'})
    expect(lesson.scene.landmarks.map(mark => mark.role)).toEqual(['bridgeStart','bridgeEnd'])
  })

  it('keeps the numerical inverse derivation and omits redundant restatements of its isolated length', () => {
    const result = solve(example('train-length-observation'))
    expect(result.answer).toBe('225 м')
    expect(result.steps.map(s => s.title)).toEqual(['Длина по координатам концов'])
    expect(result.steps[0].body).toContain('675 − 450 = 225 м')
  })
})
