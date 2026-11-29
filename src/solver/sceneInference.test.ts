import { describe, expect, it } from 'vitest'
import { catalog } from '../content/catalog'
import type { Lesson, Scalar } from '../domain/model'
import { q } from '../domain/rational'
import { workTotalAt } from './workTotal'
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
    expect(initial.simulation.stateAt(359).actors.map(a => String(a.rate))).toEqual(['1/10','1/15'])
    expect(initial.simulation.stateAt(360).actors.map(a => String(a.rate))).toEqual(['0','0'])
    expect(initial.simulation.stateAt(360).stock?.toString()).toBe('1')
    lesson.relations![0].right = '7/10'
    lesson.question = {kind:'custom', text:'Предложите свой способ'}
    const slower = absolute(lesson)
    expect(slower.inferred['solo-time']).toBe('15')
    expect(slower.simulation.stateAt(360).stock?.toString()).toBe('7/10')
    expect(t).toMatchObject({value:'812',given:false})
  })

  it('proves shared output after unit conversion and algebra without choosing individual rates', () => {
    const lesson = family()
    const x = {param:'v'}, y = {param:'w'}
    lesson.parameters = [
      {id:'v',label:'v',unit:'item/h',given:false,value:'6'},
      {id:'w',label:'w',unit:'item/h',given:false,value:'4'},
      {id:'total',label:'Total',unit:'item/h',given:true,value:'10'},
    ]
    lesson.relations = [{id:'sum', left:{op:'add',left:x,right:y}, right:{param:'total'},unit:'item/h'}]
    Object.assign(lesson.scene,{environment:'work',unit:'item',period:'minute',duration:'180',initialStock:'1/3'})
    lesson.scene.actors.push({...lesson.scene.actors[0], id:'b', stages:[{id:'b-go', start:{kind:'time',minutes:'0'},rate:y}]})
    for (const sample of ['2','8']) {
      lesson.parameters[0].value = sample
      const result = resolveScene(lesson)
      if (result.kind !== 'underdetermined' || !result.workTotal) throw new Error('Expected a proved joint output')
      expect(workTotalAt(result.workTotal,q(30))?.toString()).toBe('16/3')
      expect(workTotalAt(result.workTotal,q(180))?.toString()).toBe('91/3')
      expect(workTotalAt(result.workTotal,q(181))).toBeUndefined()
    }
    lesson.scene.finiteWork = true
    const finite = resolveScene(lesson)
    if (finite.kind !== 'underdetermined' || !finite.workTotal) throw new Error('Expected a proved finite order')
    expect(finite.workTotal.map(segment => [String(segment.end),String(segment.perMinute)])).toEqual([['58','1/6'],['180','0']])
    expect(workTotalAt(finite.workTotal,q(180))?.toString()).toBe('10')
    delete lesson.scene.finiteWork
    lesson.scene.independentStocks = true
    expect(resolveScene(lesson)).not.toHaveProperty('workTotal')
    lesson.scene.environment = 'tank'
    expect(resolveScene(lesson)).not.toHaveProperty('workTotal')
    delete lesson.scene.independentStocks
    expect(resolveScene(lesson)).not.toHaveProperty('workTotal')
  })

  it('ends the shared series at the first differing branch slope even if the totals later coincide', () => {
    const lesson = family()
    Object.assign(lesson.scene,{environment:'work',unit:'item',period:'minute'})
    lesson.relations = [{id:'roots',left:square,right:'4',unit:'1'}]
    const actor = lesson.scene.actors[0]
    actor.stages[0].rate = '3'
    actor.stages.push({id:'split', start:{kind:'time',minutes:'2'},rate:{op:'add',left:'3',right:v}},
      {id:'reverse',start:{kind:'time',minutes:'5'},rate:{op:'sub',left:'3',right:v}})
    const result = resolveScene(lesson)
    if (result.kind !== 'underdetermined' || !result.workTotal) throw new Error('Expected the shared prefix')
    expect(workTotalAt(result.workTotal,q(2))?.toString()).toBe('6')
    expect(workTotalAt(result.workTotal,q(3))).toBeUndefined()
    expect(workTotalAt(result.workTotal,q(8))).toBeUndefined()
    actor.stages[0].rate = v
    expect(resolveScene(lesson)).not.toHaveProperty('workTotal')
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

  it('uses the same physical models even if the question expression is undefined at one admitted root', () => {
    const lesson = family()
    lesson.relations = [{id:'roots',left:{op:'mul',left:v,right:{op:'sub',left:v,right:'1'}},right:'0',unit:'1'}]
    lesson.question = {kind:'position',actorId:'a',minutes:{op:'div',left:'1',right:v}}
    expect(resolveScene(lesson).kind).toBe('underdetermined')
    lesson.question.minutes = '0'
    expect(resolveScene(lesson).kind).toBe('underdetermined')
  })

  it('keeps unused rates outside the visible interval out of the proved picture and rechecks an extended view', () => {
    const lesson = family()
    const actor = lesson.scene.actors[0]
    actor.stages[0].rate = '3'
    actor.stages.push({id:'later',start:{kind:'time',minutes:'11'},rate:v})
    const visible = absolute(lesson)
    expect(visible.simulation.stateAt(8).actors[0].position.toString()).toBe('24')
    expect(visible.lesson.scene.actors[0].stages.map(s => s.id)).toEqual(['go'])
    lesson.relations = [{id:'roots',left:square,right:'4',unit:'1'}]
    expect(absolute(lesson).lesson.scene.actors[0].stages.map(s => s.id)).toEqual(['go'])
    lesson.scene.duration = '15'
    expect(resolveScene(lesson).kind).toBe('underdetermined')

    actor.stages[0].rate = '0'
    actor.stages[1].start = {kind:'distance',actorId:'a',distance:'1'}
    lesson.relations = []
    const stationary = absolute(lesson)
    expect(stationary.simulation.unreached).toEqual(['later'])
    expect(stationary.simulation.stateAt(15).actors[0].rate.toString()).toBe('0')
  })

  it('preserves proved future relative switches and requires proof anew when the visible horizon grows', () => {
    const lesson = builtIn('track-lap')
    const [first, second] = lesson.scene.actors
    lesson.scene.duration = '5'
    first.stages.push({id:'a2',start:{kind:'time',minutes:'10'},rate:{param:'pace'}})
    second.stages.push({id:'b2',start:{kind:'time',minutes:'10'},rate:{op:'sub',left:{param:'pace'},right:'3'}})
    const short = resolveScene(lesson)
    expect(short.kind).toBe('relative')
    if (short.kind !== 'relative') throw new Error('Expected a relative view')
    expect(short.lesson.scene.actors[1].stages.at(-1)?.rate).toBe('-3')
    lesson.scene.duration = '20'
    const longer = resolveScene(lesson)
    if (longer.kind !== 'relative') throw new Error('Expected a relative view at 20 min')
    expect(longer.simulation.stateAt(20).actors[1].position.toString()).toBe('10')
    second.stages[1].rate = '0' // The relative process itself is now ambiguous after minute 10.
    expect(resolveScene(lesson).kind).toBe('underdetermined')
    lesson.scene.duration = '5'
    expect(resolveScene(lesson).kind).toBe('relative')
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
