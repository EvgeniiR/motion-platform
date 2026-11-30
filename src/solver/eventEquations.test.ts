import { catalog } from '../content/catalog'
import { describe, expect, it } from 'vitest'
import type { Lesson, Scalar, Stage } from '../domain/model'
import { illustrationIssues } from '../domain/illustration'
import { compileScene } from '../domain/simulation'
import { createTaskSnapshot, decodeTaskSnapshot, openTaskCopy } from '../sharing/snapshot'
import { resolveScene } from './sceneInference'
import { solve } from './solve'

const ref = (param: string): Scalar => ({param})
const negate = (right: Scalar): Scalar => ({op:'sub',left:'0',right})
const timed = (id: string, minutes: Scalar, rate: Scalar): Stage => ({id, start:{kind:'time',minutes}, rate})
const dock = (id: string, markId: string): Stage => ({id, start:{kind:'reaches',actorId:'motor',markId}, rate:'0', docked:true})

function river(raft: boolean, reverse = false): Lesson {
  const downstream = (s: Scalar) => reverse ? negate(s) : s
  const home = reverse ? ref('d') : '0'
  return {
    id:'private-river', title:'Two piers', parameters:[
      {id:'c',label:'c',unit:'km/h',value:raft ? '2' : '777/200',given:raft,domain:{min:'0'}},
      {id:'u',label:'u',unit:'km/h',value:raft ? '83/7' : '15',given:!raft},
      {id:'d',label:'D',unit:'m',value:raft ? '24000' : '36000',given:true},
      {id:'wait',label:'W',unit:'h',value:raft ? '0' : '2/3',given:true,role:'duration'},
    ],
    scene:{environment:'river',period:'hour',unit:'km',extent:'48',duration:'400',
      current:downstream(ref('c')),landmarks:[{id:'near',label:'А',at:home},{id:'far',label:'Б',at:reverse ? '0' : ref('d')}],
      actors:[
        {id:'motor',name:'Катер',glyph:'boat',color:'#435',initial:home,stages:[
          timed('launch',raft ? '30' : '0',downstream(ref('u'))), dock('turn','far'),
          {id:'leave',start:{kind:'afterPrevious',minutes:ref('wait')},rate:negate(downstream(ref('u')))},dock('home','near'),
        ]},
        {id:'float',name:'Плот',glyph:'raft',color:'#436',initial:home,stages:[timed('release','0','0')]},
      ]},
    eventFacts:raft ? [{kind:'distanceAtStage',id:'reading',stageId:'home',actorId:'float',distance:'11'}]
      : [{kind:'elapsed',id:'duration',fromStageId:'launch',toStageId:'home',minutes:'340'}],
    question:{kind:'parameter',paramId:raft ? 'u' : 'c'},
  }
}

describe('exact inverse trips from named events', () => {
  it.each([false,true])('derives current from a timed wait across either orientation (%s)', reverse => {
    const lesson = river(false, reverse)
    expect(illustrationIssues(lesson, compileScene(lesson))).toEqual([{kind:'eventFact',id:'duration'}])
    const result = solve(lesson)
    expect(result).toMatchObject({status:'solved',answer:'3 км/ч'})
    const proof = result.steps.map(s => s.body).join(' ')
    const algebra = result.equationSteps?.map(s => s.body).join(' ')
    expect(proof.match(/36\/\(15 \+ c\) \+ 36\/\(15 − c\) = 5/g)).toHaveLength(1)
    expect(proof).toContain('1080/(225 − c²) = 5. Отсюда c² = 9.')
    expect(proof).toContain('340 − 40 = 300 мин, или 5 ч')
    expect(proof).toContain('0 ≤ c < 15')
    expect(proof).toContain('Из корней 3 и −3 этому условию подходит только 3 км/ч')
    expect(algebra).toContain('1080 = 1125 − 5c²')
    expect(algebra).toContain('c² = 9')
    expect(algebra).not.toContain('Дискриминант')
    expect(result.steps.map(step => step.title)).not.toContain('Проверяем допустимый корень')
    expect(result.steps).toContainEqual(expect.objectContaining({body:expect.stringContaining('36 ÷ 18 = 2 ч'),moment:expect.objectContaining({minutes:'120',markId:'far'})}))
    expect(result.steps).toContainEqual(expect.objectContaining({moment:expect.objectContaining({minutes:'340',markId:'near'})}))
    const view = resolveScene(lesson)
    expect(view).toMatchObject({kind:'absolute',inferred:{c:'3'}})
    if (view.kind !== 'absolute') throw new Error(view.kind)
    expect(view.simulation.events.filter(e => e.actorId === 'motor').map(e => e.time.toString())).toEqual(['0','120','160','340'])
    const raftAt = (t: number) => view.simulation.stateAt(t).actors[1].distance
    expect(raftAt(160).sub(raftAt(120)).toString()).toBe('2')
    lesson.parameters[3].value = '1/3'
    lesson.eventFacts = [{kind:'elapsed', id:'duration', fromStageId:'launch',toStageId:'home', minutes:'320'}]
    expect(solve(lesson)).toMatchObject({status:'solved',answer:'3 км/ч'})
  })

  it.each([false,true])('derives boat speed from positive raft path and release head start (%s)', reverse => {
    const lesson = river(true,reverse)
    const result = solve(lesson)
    expect(result).toMatchObject({status:'solved',answer:'10 км/ч'})
    expect(result.steps.map(s => s.title)).toContain('Исключаем корень −0,4')
    expect(result.steps.map(s => s.body).join(' ')).toContain('u > 2')
    const view = resolveScene(lesson)
    expect(view).toMatchObject({kind:'absolute',inferred:{u:'10'}})
    if (view.kind !== 'absolute') throw new Error(view.kind)
    expect(view.simulation.events.filter(e => e.actorId === 'motor').map(e => e.time.toString())).toEqual(['30','150','150','330'])
    lesson.scene.actors[1].stages[0].start = {kind:'time',minutes:'60'}
    lesson.eventFacts = [{kind:'distanceAtStage',id:'new-reading',stageId:'home',actorId:'float',distance:'9'}]
    expect(solve(lesson)).toMatchObject({status:'solved',answer:'10 км/ч'})
  })

  it.each([false,true])('can infer the signed-axis current magnitude from a raft reading (%s)', reverse => {
    const lesson = river(true,reverse)
    Object.assign(lesson.parameters[0],{given:false,value:'7'})
    Object.assign(lesson.parameters[1],{given:true,value:'10'})
    lesson.scene.actors[0].stages[0].start = {kind:'time',minutes:'0'}
    lesson.eventFacts = [{kind:'distanceAtStage',id:'raft',stageId:'home',actorId:'float',distance:'10'}]
    lesson.question = {kind:'parameter',paramId:'c'}
    expect(solve(lesson)).toMatchObject({status:'solved',answer:'2 км/ч'})
    expect(resolveScene(lesson)).toMatchObject({kind:'absolute',inferred:{c:'2'}})
  })

  it('determines only the sum of free speeds on a single timed downstream leg', () => {
    const lesson = river(false)
    lesson.parameters[1].given = false
    lesson.eventFacts = [{kind:'elapsed',id:'out',fromStageId:'launch',toStageId:'turn',minutes:'120'}]
    expect(solve(lesson).status).toBe('underdetermined')
    expect(resolveScene(lesson).kind).toBe('underdetermined')
    lesson.question = {kind:'distance', actorId:'motor', minutes:'60'}
    lesson.scene.actors[0].stages = lesson.scene.actors[0].stages.slice(0,2)
    expect(solve(lesson)).toMatchObject({status:'solved',answer:'18 км'})
  })

  it('keeps signed ambiguity, impossible and unsupported exact values distinct', () => {
    const lesson = river(false)
    delete lesson.parameters[0].domain
    const signed = solve(lesson)
    expect(signed.status).toBe('underdetermined')
    expect(signed.steps.map(s => s.body).join(' ')).toContain('|c| < 15')
    expect(signed.steps.map(s => s.body).join(' ')).toContain('±3')
    expect(resolveScene(lesson).kind).toBe('underdetermined')
    lesson.question = {kind:'arrival',actorId:'motor',markId:'near',afterMinutes:'0'}
    const arrival = solve(lesson)
    expect(arrival.status).toBe('solved')
    expect(arrival.steps.flatMap(step => step.moment ? [step.moment.minutes] : [])).not.toContain('120')
    lesson.question = {kind:'parameter',paramId:'c'}
    lesson.eventFacts = [{kind:'elapsed',id:'too-short',fromStageId:'launch',toStageId:'home',minutes:'300'}]
    expect(solve(lesson).status).toBe('inconsistent')
    if (lesson.eventFacts[0].kind !== 'elapsed') throw new Error('Missing elapsed fact')
    lesson.eventFacts[0].minutes = '350'
    expect(solve(lesson).status).toBe('unsupported')
    lesson.eventFacts[0].minutes = '328'
    expect(solve(lesson)).toMatchObject({status:'solved',answer:'0 км/ч'})
  })

  it('bounds speeds in their authored units and permits flow against the axis', () => {
    const lesson = river(false)
    Object.assign(lesson.parameters[0],{unit:'m/s',domain:{max:'0'}})
    const result = solve(lesson)
    expect(result).toMatchObject({status:'solved',answer:'-5/6 м/с'})
    const proof = result.steps.map(s => s.body).join(' ')
    expect(proof).toContain('−25/6 < c ≤ 0')
    expect(proof).toContain('−√(25/36)')
    expect(proof).not.toContain('Дискриминант')
  })

  it.each(['15','17'])('identifies a physically impossible stated upstream arrival at current %s', c => {
    const lesson = river(false)
    Object.assign(lesson.parameters[0],{given:true,value:c})
    expect(solve(lesson).status).toBe('inconsistent')
    expect(resolveScene(lesson).kind).toBe('inconsistent')
    lesson.eventFacts = []
    lesson.question = {kind:'arrival',actorId:'motor',markId:'near',afterMinutes:'0'}
    expect(solve(lesson).status).toBe('unreachable')
  })

  it('verifies concrete facts beyond the display horizon and retains only public inputs', () => {
    const lesson = river(false)
    lesson.scene.duration = '10'
    const notes = [{ id: 'private-step', text: 'private note', at: '23/7' }]
    const snap = createTaskSnapshot({version:2,lesson,notes}, {publicIllustrations:{c:'1'}})
    expect(snap.version).toBe(3)
    expect(JSON.stringify(snap)).not.toMatch(/777\/200|private note/)
    expect(decodeTaskSnapshot(snap).lesson.eventFacts).toEqual(lesson.eventFacts)
    expect(() => decodeTaskSnapshot({ ...snap, version: 1 })).toThrow()
    const copy = openTaskCopy(snap)
    expect(copy).toMatchObject({version:4, lesson:{eventFacts:lesson.eventFacts}, notes:[]})
    expect(copy.lesson.id).not.toBe(lesson.id)
    expect(solve(copy.lesson)).toMatchObject({status:'solved',answer:'3 км/ч'})
    Object.assign(lesson.parameters[0],{value:'3',given:true})
    expect(illustrationIssues(lesson,compileScene(lesson))).toEqual([])
    expect(resolveScene(lesson).kind).toBe('absolute')
    Object.assign(lesson.eventFacts![0],{toStageId:'removed'})
    expect(() => compileScene(lesson)).toThrow()
  })
})

it('checks both independent volumes against actual filling times after the teacher edits the givens',() => {
  const lesson = structuredClone(catalog.find(l => l.id === 'practice-flow-reservoir-inspection')!)
  lesson.parameters.find(p => p.id === 'firstVolume')!.value = '180'
  lesson.parameters.find(p => p.id === 'secondVolume')!.value = '90'
  lesson.parameters.find(p => p.id === 'timeGap')!.value = '10'
  const proof = solve(lesson)
  const text = proof.steps.map(s => s.body).join(' ')
  expect(proof.answerKey).toBe('12')
  expect(text).toContain('180 ÷ 12 = 15 мин')
  expect(text).not.toContain('18 = 18')
})

it('keeps the mathematical order of the subtracted times distinct from the numbering of the printers',() => {
  const proof = solve(catalog.find(l => l.id === 'ege-work-rate-compare-01')!)
  const check = proof.steps.find(s => s.title === 'Проверяем разность времён')!
  expect(proof.steps[1].body).toContain('60/x − 45/(x + 3) = 2')
  expect(check.body).toContain('60 ÷ 12 = 5 ч')
  expect(check.body).toContain('45 ÷ 15 = 3 ч')
  expect(check.body).toContain('5 − 3 = 2 ч')
  expect(check.body).not.toContain('Первое время')
})
