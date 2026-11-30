import { describe, expect, it } from 'vitest'
import { generateStatementQuestion } from '../content/statement'
import type { Lesson, Scalar, Stage } from '../domain/model'
import { validateLesson } from '../domain/validation'
import { decodeLessonDocument, serializeLessonDocument } from '../library/storage'
import { createTaskSnapshot, decodeTaskSnapshot, openTaskCopy } from '../sharing/snapshot'
import { variantInputs, varyLesson } from '../variants/sources'
import { solve } from './solve'

const time = (id: string, minutes: Scalar, rate: Scalar): Stage => ({id, start:{kind:'time', minutes}, rate})
const atMark = (id: string, markId: string, rate: Scalar): Stage => ({id, start:{kind:'reaches', actorId:'car', markId}, rate})
const scale = {param:'scale'}
const share = (factor: string): Scalar => ({op:'mul', left:scale, right:factor})
const measured = (stages: Stage[], end: Scalar): Lesson => ({
  id:'average', title:'Average speed', parameters:[],
  scene:{environment:'road', period:'hour', unit:'km', duration:'300', extent:'500', landmarks:[],
    actors:[{id:'car', name:'Автомобиль', glyph:'car', color:'#143583', initial:'0', stages}]},
  question:{kind:'averageSpeed', actorId:'car', fromMinutes:'0', toMinutes:end},
})

describe('average speed along the ground', () => {
  it('weights stages by duration and keeps a question input in its authored unit (EGE 99606)', () => {
    const lesson = measured([time('a','0','50'), time('b','120','100'), time('c','180','75')], {param:'end'})
    lesson.parameters.push({id:'end', label:'T', unit:'h', given:true, value:'5'})
    expect(solve(lesson)).toMatchObject({answer:'70 км/ч', moment:{minutes:'300'}})
    expect(generateStatementQuestion(lesson)).toContain('среднюю скорость')
    expect(solve(varyLesson(lesson, {'parameter:end':'4'})).answer).toBe('68,75 км/ч')
    expect(variantInputs(lesson).map(s => s.id)).toContain('parameter:end')
  })

  it('clips the requested interval, counts stops, and adds the inbound distance', () => {
    const lesson = measured([time('a','0','4'),time('rest','30','0'),time('b','60','-8')], '75')
    lesson.question = {kind:'averageSpeed', actorId:'car', fromMinutes:'15', toMinutes:'75'}
    expect(solve(lesson)).toMatchObject({status:'solved',answer:'3 км/ч',evidence:{
      kind:'route',quantity:'averageSpeed',rows:[
        {minutes:'15',value:'0'}, {minutes:'30',value:'1'}, {minutes:'60',value:'1'}, {minutes:'75',value:'3'},
      ],
    }})
    lesson.scene.actors.push({...lesson.scene.actors[0], id:'other', stages:[time('other-start','45','5')]})
    const model = solve(lesson).steps.find(step => step.model)?.model
    expect(model?.rows).toMatchObject([
      {values:['4','4 × 0,25 = 1','0,25'], moment:{minutes:'30'}},
      {label:'Остановка', values:['0','0','30 мин = 0,5 ч'], moment:{minutes:'60'}},
      {values:['8','8 × 0,25 = 2','0,25'], moment:{minutes:'75'}},
      {values:['—','3','1'], total:true},
    ])
    lesson.scene.period = 'minute'
    expect(solve(lesson).answer).toBe('3 км/мин')
  })

  it('counts the river current, mooring and the reverse leg in shore distance', () => {
    const lesson = measured([time('a','0','8'),{...time('rest','60','0'),docked:true},time('b','120','-12')], '180')
    Object.assign(lesson.scene,{environment:'river',current:'2'})
    expect(solve(lesson).answer).toBe('20/3 км/ч')
  })

  it('computes a named route finish from unequal lengths (EGE 99607), including beyond the preview horizon', () => {
    const lesson = measured([time('a','0','50'), atMark('b','first','90'), atMark('c','second','100'), atMark('done','finish','0')], '1')
    lesson.scene.landmarks = [['first','190'],['second','370'],['finish','540']].map(([id,at]) => ({id,at,label:id}))
    lesson.question = {kind:'averageSpeed', actorId:'car', fromMinutes:'0', toStageId:'done'}
    expect(solve(lesson)).toMatchObject({answer:'72 км/ч', moment:{minutes:'450'}})
    expect(generateStatementQuestion(lesson)).toContain('finish')
    const doc = serializeLessonDocument({version:2, lesson, notes:[]})
    expect(doc.version).toBe(8)
    expect(() => decodeLessonDocument({...doc,version:7})).toThrow('version 8')
    const snapshot = createTaskSnapshot(doc)
    expect(snapshot.version).toBe(6)
    expect(openTaskCopy(decodeTaskSnapshot(snapshot)).lesson.question).toEqual(lesson.question)
    expect(() => decodeTaskSnapshot({...snapshot,version:5})).toThrow()
    const terminal = lesson.scene.landmarks.find(mark => mark.id === 'finish')!
    terminal.label = 'Граница маршрута'
    expect(generateStatementQuestion(lesson)).toContain('за весь путь до отметки «Граница маршрута»')
    const originalQuestion = lesson.question
    lesson.question = {...originalQuestion, fromMinutes:'30'}
    expect(generateStatementQuestion(lesson)).toContain('с момента 30 мин до конечной остановки у отметки «Граница маршрута»')
    lesson.question = {...originalQuestion, toStageId:'c'}
    expect(generateStatementQuestion(lesson)).toContain('до начала этапа 3')
    expect(generateStatementQuestion(lesson)).toContain('second')
    lesson.question = originalQuestion
    lesson.scene.actors[0].stages[1].rate = '-90'
    expect(solve(lesson).status).toBe('unreachable')
  })

  it('derives 88 from equal thirds without reading an unknown route length (EGE 99605)', () => {
    const lesson = measured([time('a','0','60'),atMark('b','one','120'),atMark('c','two','110'),atMark('d','end','0')], '1')
    lesson.parameters = [{id:'scale', label:'S', unit:'km', given:false, domain:{min:'0',minExclusive:true},
      get value(): string {throw Error('private sample read')}}]
    lesson.scene.extent = scale
    lesson.scene.landmarks = ['one','two','end'].map((id,i) => ({id,label:id,at:share(['1/3','2/3','1'][i])}))
    lesson.question = {kind:'averageSpeed', actorId:'car', fromMinutes:'0', toStageId:'d'}
    const answer = solve(lesson)
    expect(answer).toMatchObject({status:'solved',answer:'88 км/ч'})
    expect(answer.evidence).toBeUndefined()
    expect(answer.steps.every(s => !s.moment)).toBe(true)
    const model = answer.steps.find(step => step.model)?.model
    expect(model?.rows.slice(0,3)).toEqual([
      {label:'Участок 1', values:['60','d','d/60']},
      {label:'Участок 2', values:['120','d','d/120']},
      {label:'Участок 3', values:['110','d','d/110']},
    ])
    expect(model?.rows.every(row => !row.moment)).toBe(true)
    expect(answer.steps.at(-1)?.body).toContain('Сокращаем d')
    lesson.scene.landmarks[0].at = '1/4'
    expect(solve(lesson).status).toBe('underdetermined')
  })

  it('uses time shares when the duration is unknown (EGE 99603)', () => {
    const lesson = measured([time('a','0','74'),time('b',share('1/2'),'66')], scale)
    lesson.parameters = [{id:'scale', label:'T', unit:'h', given:false, value:'111', domain:{min:'0',minExclusive:true}}]
    const answer = solve(lesson)
    expect(answer).toMatchObject({answer:'70 км/ч'})
    expect(answer.steps.at(-1)?.body).toContain('37 + 33 = 70 км')
    expect(answer.moment).toBeUndefined()
  })

  it('rejects empty or reversed intervals, ambiguous ends and deleted actors or stages', () => {
    const lesson = measured([time('a','0','20')], '0')
    for (const fields of [{}, {fromMinutes:'1'}, {fromMinutes:'-1'}, {toMinutes:'10',toStageId:'a'},
      {toMinutes:undefined,toStageId:'missing'}, {actorId:'missing',toMinutes:'10'}])
      expect(() => validateLesson({...lesson,question:{...lesson.question,...fields}})).toThrow()
    lesson.question = {kind:'averageSpeed',actorId:'car',fromMinutes:'0',toStageId:'a'}
    expect(solve(lesson).status).toBe('inconsistent')
  })
})
