import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { illustrationIssues } from '../domain/illustration'
import type { Lesson } from '../domain/model'
import { compileScene } from '../domain/simulation'
import { validateLesson } from '../domain/validation'
import { decodeLessonDocument } from '../library/storage'
import { createTaskSnapshot, decodeTaskSnapshot, openTaskCopy } from '../sharing/snapshot'
import { solve } from '../solver/solve'
import Views from '../timeline/Views'

function train(): Lesson {
  return {
    id:'rail', title:'Длина поезда',
    parameters:[
      {id:'length', label:'Длина поезда', given:false, value:'180', unit:'m'},
      {id:'speed', label:'Скорость', given:true, value:'54', unit:'km/h'},
    ],
    scene:{environment:'rail', unit:'m', period:'minute', extent:'900', duration:'2',landmarks:[], actors:[{
      id:'train', name:'Поезд', glyph:'train',color:'#116b64',initial:'0',length:{param:'length'},
      stages:[{id:'go', start:{kind:'time',minutes:'0'},rate:{param:'speed'}}],
    }]},
    question:{kind:'parameter',paramId:'length'},
    observations:[{id:'end',quantity:{kind:'leftEnd',actorId:'train'},minutes:'3/4',value:'450'}],
  }
}

describe('geometric train-end readings', () => {
  it('determines length from a single endpoint given, independently of the trial value', () => {
    const lesson = train()
    const first = solve(lesson)
    expect(first.answer).toBe('225 м')
    const derivation = first.steps.map(step => step.body).join(' ')
    expect(derivation).toContain('Время движения 45 с')
    expect(derivation).toContain('54 км/ч = 15 м/с')
    expect(derivation).toContain('15 × 45 = 675 м')
    expect(derivation).toContain('хвост поезда был на отметке 450 м')
    expect(derivation).toContain('675 − 450 = 225 м')
    const simulation = compileScene(lesson)
    expect(simulation.stateAt('3/4').actors[0].leftEnd?.toString()).toBe('495')
    expect(illustrationIssues(lesson,simulation)).toEqual([{kind:'observation',id:'end'}])
    lesson.parameters[0].value = '225'
    expect(illustrationIssues(lesson,compileScene(lesson))).toEqual([])
    lesson.parameters[0].value = '180'
    lesson.observations![0].minutes = '2/3'
    const edited = solve(lesson)
    expect(edited.answer).toBe('150 м')
    expect(edited.steps.map(step => step.body).join(' ')).toContain('600 − 450 = 150 м')
    lesson.parameters[0].unit = 'km'
    lesson.parameters[0].value = '0.18'
    expect(solve(lesson).answer).toBe('0,15 км')
    lesson.observations![0].value = '650'
    expect(solve(lesson).status).toBe('inconsistent')
  })

  it('keeps equivalent forward observations comparable in minutes and seconds', () => {
    const lesson = train()
    for (const [speed,time,expected] of [['54','3/4','225'],['56','3/4','250'],['52','3/4','200'],['54','1','450']]) {
      lesson.parameters[1].value = speed
      lesson.observations![0].minutes = time
      const result = solve(lesson)
      expect(result.answerKey).toBe(expected)
      expect(result.steps[0].methodKey).toBe('train-length:forward-from-origin')
    }
    const actor = lesson.scene.actors[0]
    actor.stages[0].rate = {op:'sub',left:'0',right:{param:'speed'}}
    lesson.observations![0].value = '-1000'
    expect(solve(lesson).steps[0].methodKey).toBeUndefined()
    actor.stages[0].rate = {param:'speed'}
    actor.stages.push({id:'restart',start:{kind:'time',minutes:'1/2'},rate:{param:'speed'}})
    expect(solve(lesson).steps[0].methodKey).toBeUndefined()
  })

  it('preserves the lower endpoint on reversal and while stopped', () => {
    const lesson = train()
    const actor = lesson.scene.actors[0]
    actor.stages.push({id:'stop', start:{kind:'time',minutes:'1/2'},rate:'0'},
      {id:'reverse',start:{kind:'time',minutes:'1'},rate:{op:'sub',left:'0',right:{param:'speed'}}})
    const simulation = compileScene(lesson)
    expect(simulation.stateAt('3/4').actors[0].leftEnd?.toString()).toBe('270')
    const reverse = simulation.stateAt('3/2').actors[0]
    expect([reverse.position.toString(), reverse.leftEnd?.toString()]).toEqual(['0','-180'])
    lesson.observations![0] = {...lesson.observations![0],minutes:'3/2',value:'-225'}
    expect(solve(lesson).answer).toBe('225 м')
    lesson.observations![0].quantity = {kind:'position',actorId:'train'}
    lesson.observations![0].value = '0'
    expect(solve(lesson).status).toBe('underdetermined')
  })

  it('supports authored arithmetic for length and preserves its units', () => {
    const lesson = train()
    lesson.scene.actors[0].length = {op:'add',left:{param:'length'},right:'25'}
    expect(solve(lesson).answer).toBe('200 м')
    lesson.parameters[1].given = false
    expect(solve(lesson).status).not.toBe('solved')
  })

  it('round-trips the isolated reading in a public copy with its own explicit trial', () => {
    const lesson = train()
    const doc = decodeLessonDocument({version:1,lesson,notes:[]})
    const snapshot = createTaskSnapshot(doc,{publicIllustrations:{length:'190'}})
    const reopened = openTaskCopy(decodeTaskSnapshot(JSON.parse(JSON.stringify(snapshot))))
    expect(reopened.lesson.observations).toEqual(lesson.observations)
    expect(reopened.lesson.parameters[0].value).toBe('190')
    expect(solve(reopened.lesson).answer).toBe('225 м')
  })

  it('requires a measured train for leftEnd and loads older point-train documents', () => {
    const lesson = train()
    lesson.scene.actors[0].glyph = 'car'
    expect(() => validateLesson(lesson)).toThrow()
    lesson.scene.actors[0].glyph = 'train'
    lesson.scene.environment = 'road'
    expect(() => validateLesson(lesson)).toThrow()
    lesson.scene.environment = 'rail'
    delete lesson.scene.actors[0].length
    expect(() => decodeLessonDocument({version:1,lesson,notes:[]})).toThrow()
    lesson.observations![0].quantity = {kind:'position',actorId:'train'}
    expect(() => decodeLessonDocument({version:1,lesson,notes:[]})).not.toThrow()
    expect(compileScene(lesson).stateAt(0).actors[0].leftEnd).toBeUndefined()
  })

  it.each(['graph','table'] as const)('renders the authored end separately from the trial in the %s', mode => {
    const lesson = train()
    lesson.scene.actors.unshift({id:'point',name:'Дрезина',glyph:'train',color:'grey',initial:'12',stages:[]})
    const simulation = compileScene(lesson)
    const props = {lesson, simulation,frame:simulation.stateAt('3/4'),onSeek:()=>{},mode}
    const hidden = renderToStaticMarkup(<Views {...props} showMeasurements={false} />)
    expect(hidden).toContain('450')
    expect(hidden).not.toContain('495')
    expect(hidden).not.toContain('Дрезина')
    const shown = renderToStaticMarkup(<Views {...props} />)
    expect(shown).toContain('data-quantity="leftEnd"')
    expect(shown).toContain('495')
    expect(shown).not.toContain('Дрезина')
  })
})
