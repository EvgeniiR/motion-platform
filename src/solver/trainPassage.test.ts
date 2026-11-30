import { describe, expect, it } from 'vitest'
import type { Lesson, Stage } from '../domain/model'
import { compileScene } from '../domain/simulation'
import { validateLesson } from '../domain/validation'
import { createTaskSnapshot, decodeTaskSnapshot, openTaskCopy } from '../sharing/snapshot'
import { solve } from './solve'

const stage = (id: string, minutes: string, rate: string): Stage => ({id, start:{kind:'time', minutes}, rate})
function track(initial = '0', stages = [stage('start','0','600')]): Lesson {
  return {
    id:'pass', title:'Passage', parameters:[],
    scene:{
      environment:'rail', unit:'m', period:'minute', extent:'1000', duration:'3/2',
      actors:[{id:'train',name:'Поезд',glyph:'train',color:'#112233',initial,length:'180',stages}],
      landmarks:[{id:'a', label:'A', at:'0'}, {id:'b',label:'B',at:'540'}],
    }, question:{kind:'trainPassage',actorId:'train',entryMarkId:'a',exitMarkId:'b'},
  }
}

describe('complete passage of an extended train', () => {
  it('adds bridge and train lengths in common units and distinguishes the two endpoints', () => {
    const lesson = track()
    lesson.parameters = [
      {id:'v',label:'v',unit:'km/h',value:'36',given:true},
      {id:'L',label:'L',unit:'km',value:'0.18',given:true},
    ]
    const train = lesson.scene.actors[0]
    train.length = {param:'L'}
    train.stages[0].rate = {param:'v'}
    const solved = solve(lesson)
    expect(solved).toMatchObject({status:'solved',answer:'72 с (1,2 мин)', evidence:{
      kind:'trainPassage',unit:'м',direction:1,length:'180',entryName:'A',exitName:'B',entryLevel:'0',exitLevel:'540',
      segments:[{minutes:'0',right:'0',perMinute:'600',speedReading:'36 км/ч = 10 м/с'}],entry:'0',exit:'6/5',elapsed:'6/5',rows:[
        {minutes:'0',values:['-180','0'],reason:'entry'}, {minutes:'6/5',values:['540','720'],reason:'exit'},
      ],
    }})
    expect(solved.steps).toHaveLength(2)
    expect(solved.steps[0]).toMatchObject({body:expect.stringContaining('540 + 180 = 720 м'),moment:{minutes:'0',markId:'a'}})
    expect(solved.steps[1]).toMatchObject({body:expect.stringContaining('36 км/ч = 10 м/с'),moment:{minutes:'6/5',markId:'b'}})
    expect(solved.steps[1].body).toContain('720 ÷ 10 = 72 с')
    expect(compileScene(lesson).stateAt(1).actors[0].position.sub(180).toString()).toBe('420')
    lesson.scene.duration = '1'
    expect(solve(lesson)).toEqual(solved)
    lesson.question = {kind:'trainPassage',actorId:'train',entryMarkId:'a',exitMarkId:'a'}
    expect(solve(lesson)).toMatchObject({answer:'18 с (0,3 мин)', evidence:{exit:'3/10'}})
  })
  it('uses the left end as the leading end on a leftward approach to a bridge or a post', () => {
    const lesson = track('780',[stage('start','0','-600')])
    lesson.question = {kind:'trainPassage',actorId:'train',entryMarkId:'b',exitMarkId:'a'}
    expect(solve(lesson)).toMatchObject({answer:'72 с (1,2 мин)',evidence:{direction:-1,entry:'1/10',exit:'13/10',rows:[
      {values:['540','720']},{values:['-180','0']},
    ]}})
    expect(solve(lesson).steps.at(-1)?.body).toContain('720 ÷ 10 = 72 с')
    lesson.question.exitMarkId = 'b'
    expect(solve(lesson)).toMatchObject({answer:'18 с (0,3 мин)',evidence:{direction:-1,entry:'1/10',exit:'2/5'}})
  })
  it('derives the approach time, the distance before a speed change and the remaining clearance', () => {
    const lesson = track('0',[stage('go','0','400'), stage('change','1/2','200')])
    lesson.scene.actors[0].length = '120'
    lesson.scene.landmarks[0].at = '180'
    lesson.question = {kind:'trainPassage',actorId:'train',entryMarkId:'a',exitMarkId:'a'}
    const worked = solve(lesson)
    const steps = worked.steps.map(s => s.body)
    expect(steps[0]).toContain('180 ÷ (20/3) = 27 с')
    expect(steps[1]).toContain('30 − 27 = 3 с')
    expect(steps[2]).toContain('3 + 30 = 33 с')
    expect(worked.steps[1].model?.rows).toMatchObject([
      {values:['20/3','20/3 × 3 = 20','3'], moment:{minutes:'9/20'}},
      {values:['10/3','120 − 20 = 100','100 ÷ (10/3) = 30'], moment:{minutes:'1/2'}},
    ])
    lesson.scene.actors[0].stages[1].rate = '100'
    expect(solve(lesson).steps[1].model?.rows[1].values[2]).toBe('100 ÷ (5/3) = 60')
  })
  it('includes stops from first contact, interior reversals, and an exit exactly when the train turns', () => {
    const lesson = track('-10', [
      stage('move','0','10'), stage('wait','1','0'), stage('forward','3','10'),
      stage('back','5','-5'), stage('finish','6','10'), stage('turn','7','-3'),
    ])
    lesson.scene.actors[0].length = '5'
    lesson.scene.landmarks[1].at = '20'
    const solved = solve(lesson)
    expect(solved).toMatchObject({answer:'360 с (6 мин)',evidence:{entry:'1',exit:'7',rows:[
      {minutes:'1',values:['-5','0']},{minutes:'3',values:['-5','0']},{minutes:'5',values:['15','20']},
      {minutes:'6',values:['10','15']},{minutes:'7',values:['20','25']},
    ]}})
    expect(solved.steps[2].model?.rows).toMatchObject([
      {values:['0','0','120'], moment:{minutes:'1'}},
      {values:['1/6','20','120'], moment:{minutes:'3'}},
      {values:['-1/12','-5','60'], moment:{minutes:'5'}},
      {values:['1/6','10','60'], moment:{minutes:'6'}},
      {values:['—','25','360'], total:true},
    ])
    const initialHold = track('0',[stage('go','3','600')])
    expect(solve(initialHold)).toMatchObject({evidence:{entry:'0',exit:'21/5',elapsed:'21/5'}})
  })
  it('requires a fresh approach after partial coverage or an aborted crossing', () => {
    const partial = track('100')
    expect(solve(partial).status).toBe('unreachable')
    partial.scene.actors[0].stages = [stage('reverse','0','-100'),stage('retry','1','600')]
    expect(solve(partial).status).toBe('unreachable') // Boundary contact from inside; no outside approach.
    partial.scene.actors[0].stages[1] = stage('retry','2','600')
    expect(solve(partial)).toMatchObject({answer:'72 с (1,2 мин)',evidence:{entry:'13/6',exit:'101/30'}})
    const retry = track('0',[stage('forward','0','180'),stage('back','1','-360'),stage('retry','2','600')])
    expect(solve(retry)).toMatchObject({answer:'72 с (1,2 мин)',evidence:{entry:'23/10',exit:'7/2'}})
    expect(solve(track('0',[stage('go','0','-1')])).status).toBe('unreachable')
  })
  it('uses only the givens, including cancelled symbolic translations and length fixed by an equation', () => {
    const lesson = track()
    lesson.parameters = [{id:'p',label:'p',unit:'m',value:'17',given:false}]
    const offset = {param:'p'}
    lesson.scene.actors[0].initial = offset
    lesson.scene.landmarks[0].at = offset
    lesson.scene.landmarks[1].at = {op:'add',left:offset,right:'540'}
    const shifted = solve(lesson)
    expect(shifted).toMatchObject({answer:'72 с (1,2 мин)',evidence:{origin:'entry',entryLevel:'0',exitLevel:'540'}})
    lesson.parameters[0].value = '999'
    expect(solve(lesson)).toEqual(shifted)
    lesson.parameters.push({id:'L',label:'Длина',unit:'m',value:'77',given:false})
    lesson.scene.actors[0].length = {param:'L'}
    const unknown = solve(lesson)
    expect(unknown.status).toBe('underdetermined')
    expect(unknown.evidence).toBeUndefined()
    lesson.relations = [{id:'length',left:{param:'L'},right:'180',unit:'m'}]
    expect(solve(lesson)).toMatchObject({answer:'72 с (1,2 мин)',evidence:{exit:'6/5'}})
  })
  it('does not select one entrance time when both algebraic roots give the same passage duration', () => {
    const lesson = track()
    lesson.parameters = [{id:'offset',label:'s',unit:'m',value:'3',given:false}]
    const ref = {param:'offset'}
    lesson.scene.actors[0].initial = ref
    // (s+5)(s+10)=0 gives two possible approach distances.
    lesson.relations = [{id:'offset-roots',unit:'m*m',left:{
      op:'mul',left:{op:'add',left:ref,right:'5'},right:{op:'add',left:ref,right:'10'},
    },right:'0'}]
    const result = solve(lesson)
    expect(result).toMatchObject({status:'solved',answer:'72 с (1,2 мин)'})
    expect(result.evidence).toBeUndefined()
  })
  it('checks train geometry, mark references, aliases and snapshot round-trip', () => {
    const lesson = track()
    expect(openTaskCopy(decodeTaskSnapshot(createTaskSnapshot({version:2,lesson,notes:[]}))).lesson.question).toEqual(lesson.question)
    lesson.question = {kind:'trainPassage',actorId:'train',entryMarkId:'a',exitMarkId:'missing'}
    expect(() => validateLesson(lesson)).toThrow(/missing/)
    lesson.question.exitMarkId = 'b'
    lesson.scene.landmarks[1].at = '0'
    expect(() => validateLesson(lesson)).toThrow(/mark/i)
    lesson.question.exitMarkId = 'a'
    validateLesson(lesson)
    delete lesson.scene.actors[0].length
    expect(() => validateLesson(lesson)).toThrow(/train/)
    lesson.scene.actors[0].length = '3'
    lesson.scene.environment = 'road'
    expect(() => validateLesson(lesson)).toThrow(/train/)
  })
})
