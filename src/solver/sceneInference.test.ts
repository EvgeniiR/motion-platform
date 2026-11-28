import { describe, expect, it } from 'vitest'
import { catalog } from '../content/catalog'
import type { Lesson, Scalar } from '../domain/model'
import { resolveScene } from './sceneInference'

const builtIn = (id: string) => structuredClone(catalog.find(lesson => lesson.id === id)!)
function absolute(lesson: Lesson) {
  const result = resolveScene(lesson)
  expect(result.kind).toBe('absolute')
  if (result.kind !== 'absolute') throw new Error('Expected fixed physical scene')
  return result
}
function family(): Lesson {
  return {
    id:'family', title:'Family', parameters:[{id:'v',label:'v',unit:'',given:false,value:'91'}],
    scene:{environment:'road',unit:'m',period:'minute',extent:'10',duration:'8',landmarks:[],
      actors:[{id:'a',name:'A',glyph:'car',color:'#ac5',initial:'0',stages:[
        {id:'go',start:{kind:'time',minutes:'0'},rate:{param:'v'}},
      ]}]}, question:{kind:'custom',text:''},
  }
}
const v: Scalar = {param:'v'}
const square: Scalar = {op:'mul',left:v,right:v}

describe('proof-derived scene inference', () => {
  it('infers a positive physical root for work, independently of the trial and of the chosen question', () => {
    const lesson = builtIn('inverse-shared-order')
    const t = lesson.parameters.find(p => p.id === 'solo-time')!
    t.value = '812'
    const initial = absolute(lesson)
    expect(initial.inferred['solo-time']).toBe('10')
    expect(initial.simulation.stateAt(360).actors.map(a => String(a.rate))).toEqual(['1/10','1/15'])
    expect(initial.simulation.stateAt(360).stock?.toString()).toBe('1')
    lesson.relations![0].right = '7/10'
    lesson.question = {kind:'custom', text:'Предложите свой способ'}
    const slower = absolute(lesson)
    expect(slower.inferred['solo-time']).toBe('15')
    expect(slower.simulation.stateAt(360).stock?.toString()).toBe('7/10')
    expect(t).toMatchObject({value:'812',given:false})
  })

  it('recovers rail length and updates its physical endpoints after editing the given observation', () => {
    const lesson = builtIn('train-length-observation')
    const privateLength = lesson.parameters.find(p => p.id === 'train-length')!
    expect(privateLength.value).toBe('180')
    const check = (length:string,left:string) => {
      const scene = absolute(lesson)
      expect(scene.inferred['train-length']).toBe(length)
      const frame = scene.simulation.stateAt('3/4').actors[0]
      expect([frame.leftEnd,frame.position].map(String)).toEqual([left,'675'])
    }
    check('225','450')
    lesson.observations![0].value = '525'
    check('150','525')
    expect(privateLength.value).toBe('180')
  })

  it('uses both sightings to infer lake position and speed and detects contradictory givens', () => {
    const lesson = builtIn('lake-crossing')
    lesson.parameters.forEach(p => p.value = '999')
    const scene = absolute(lesson)
    expect(scene.inferred).toEqual({'initial-position':'1','boat-speed':'12'})
    expect(scene.simulation.stateAt(50).actors[0].position.toString()).toBe('11')
    lesson.observations!.push({...lesson.observations![0],id:'conflict',value:'0'})
    expect(resolveScene(lesson).kind).toBe('inconsistent')
  })

  it('shows a unique absolute scene despite an unrelated unknown or a cancelled free rate', () => {
    const lesson = builtIn('cyclist-pursuit')
    lesson.parameters.push({id:'free',label:'F',unit:'m',value:'523',given:false})
    const scene = absolute(lesson)
    expect(scene.inferred).not.toHaveProperty('free')
    expect(scene.simulation.events.some(e => e.stageId === 'second-departure')).toBe(true)
    expect(scene.simulation.stateAt(60).actors.map(a => a.position.toString())).toEqual(['12','9'])
    const another = family()
    another.scene.actors[0].stages[0].rate = {op:'add',left:{op:'sub',left:v,right:v},right:'3'}
    expect(absolute(another).simulation.stateAt(2).actors[0].position.toString()).toBe('6')
  })

  it('requires agreement of all admissible roots and reports proven ambiguity when their trajectories differ', () => {
    const lesson = family()
    lesson.relations = [{id:'roots',left:square,right:'4',unit:'1'}]
    expect(resolveScene(lesson).kind).toBe('underdetermined')
    lesson.scene.actors[0].stages[0].rate = square
    expect(absolute(lesson).simulation.stateAt(2).actors[0].position.toString()).toBe('8')
    expect(absolute(lesson).inferred).not.toHaveProperty('v')
    lesson.relations[0].right = '-4'
    expect(resolveScene(lesson).kind).toBe('inconsistent')
  })

  it('projects the track to the first rider and shows only exact quantities in that frame', () => {
    const lesson = builtIn('track-lap')
    const before = structuredClone(lesson)
    for (const sample of ['42','-997']) {
      lesson.parameters.find(p => p.id === 'pace')!.value = sample
      const scene = resolveScene(lesson)
      expect(scene.kind).toBe('relative')
      if (scene.kind !== 'relative') throw new Error('Expected relative ring')
      expect(scene.referenceActorId).toBe('first')
      expect(scene.lesson.scene.landmarks).toEqual([])
      expect(scene.lesson.observations).toBeUndefined()
      expect(scene.lesson.parameters).toEqual([])
      const units = scene.simulation.stateAt(20).actors
      expect(units.map(a => String(a.position))).toEqual(['0','14'])
      expect(units.map(a => String(a.rate))).toEqual(['0','21'])
      expect(scene.inferred).not.toHaveProperty('pace')
    }
    expect(lesson.scene).toEqual(before.scene)
    expect(lesson.question).toEqual(before.question)
  })

  it('keeps exact relative motion across a stage boundary where the common unknown speed changes', () => {
    const lesson = builtIn('track-lap')
    const [first,second] = lesson.scene.actors
    const common: Scalar = {op:'mul',left:{param:'pace'},right:'2'}
    first.stages.push({id:'f2',start:{kind:'time',minutes:'10'},rate:common})
    second.stages.push({id:'s2',start:{kind:'time',minutes:'10'},rate:{op:'sub',left:common,right:'3'}})
    const scene = resolveScene(lesson)
    expect(scene.kind).toBe('relative')
    if (scene.kind !== 'relative') throw new Error('Expected staged relative scene')
    expect(scene.simulation.stateAt(20).actors.map(a => String(a.position))).toEqual(['0','10'])
    expect(scene.simulation.stateAt(10).actors.map(a => String(a.rate))).toEqual(['0','-3'])
  })

  it('does not promote one successful witness to a unique scene when a constraint exceeds the method', () => {
    const lesson = family()
    lesson.parameters[0].domain = {min:'0'}
    lesson.relations = [{id:'cube',left:{op:'mul',left:square,right:v},right:'8',unit:'1'}]
    expect(resolveScene(lesson).kind).toBe('unsupported')
    lesson.relations = []
    expect(resolveScene(lesson).kind).toBe('underdetermined')
  })
})
