import { describe, expect, it } from 'vitest'
import { exerciseById } from '../content/exercises'
import { projectGraphMotion } from '../domain/graphSegment'
import type { Lesson } from '../domain/model'
import { withAppLocale } from '../i18n/locale'
import { solve } from './solve'

function speedChart(): Lesson {
  return structuredClone(exerciseById.get('exercise-speed-chart')!.lesson)
}

function singleLeg(unit: string, from: string, to: string, endMinutes: string): Lesson {
  const lesson: Lesson = {
    id:'area',title:'Velocity graph',parameters:[],question:{kind:'distance',actorId:'car',minutes:endMinutes},
    scene:{environment:'road',unit,period:'minute',extent:'100',duration:endMinutes,landmarks:[],
      actors:[{id:'car', name:'Car', glyph:'car', color:'#114422', initial:from, stages:[
        {id:'leg',start:{kind:'time',minutes:'0'},rate:'0',graph:{quantity:'position',from,to,endMinutes}},
        {id:'end',start:{kind:'time',minutes:endMinutes},rate:'0'},
      ]}]},
  }
  return projectGraphMotion(lesson)
}

describe('area of a declared velocity graph', () => {
  it('totals triangles, rectangles, stops and trapezoids on the editable five-hour graph', () => {
    const lesson = speedChart()
    lesson.question = {kind:'distance',actorId:'speed',minutes:'300'}
    const path = solve(lesson)
    expect(path).toMatchObject({answer:'150 км',moment:{minutes:'300'},evidence:{kind:'velocityArea',quantity:'distance'}})
    expect(path.steps[0].model?.rows[0]).toMatchObject({label:'0–30',values:['0 → 40','0,5','(0 + 40) ÷ 2 × 0,5 = 10']})
    expect(path.steps[0].model?.rows.at(-1)?.values).toEqual(['—','5','150'])
    lesson.question = {kind:'averageSpeed',actorId:'speed',fromMinutes:'0',toStageId:'end'}
    withAppLocale('en', () => {
      const average = solve(lesson)
      expect(average).toMatchObject({answer:'30 km/h',evidence:{quantity:'averageSpeed'}})
      expect(average.steps.at(-1)?.body).toContain('150 ÷ 5 = 30 km/h')
    })
    lesson.question = {kind:'distance',actorId:'speed',minutes:'255'}
    expect(solve(lesson).answer).toBe('138,75 км')
  })

  it('clips a reversal to the question interval, splits it at zero and converts seconds', () => {
    const lesson = singleLeg('m/s','10','-10','1/2')
    expect(solve(lesson).answer).toBe('150 м')
    lesson.question = {kind:'averageSpeed',actorId:'car',fromMinutes:'1/8',toMinutes:'3/8'}
    const average = solve(lesson)
    expect(average).toMatchObject({answer:'2,5 м/с',evidence:{speedUnit:'m/s',distanceUnit:'m',segments:[
      {fromMinutes:'1/8',toMinutes:'1/4',fromVelocity:'5',toVelocity:'0',distance:'75/4'},
      {fromMinutes:'1/4',toMinutes:'3/8',fromVelocity:'0',toVelocity:'-5',distance:'75/4'},
    ]}})
    expect(average.steps.at(-1)?.body).toContain('37,5 ÷ 15 = 2,5 м/с')
  })

  it('reads times in their declared units and avoids exposing hidden illustrations even when path and velocity change have equal magnitudes', () => {
    const lesson = singleLeg('km/h','10','0','120')
    lesson.parameters = [
      {id:'time',label:'T',unit:'h',given:true,value:'2'},
      {id:'extent',label:'scale',unit:'km/h',given:false,domain:{min:'1'},
        get value():string { throw Error('Illustration value read during proof') }},
    ]
    lesson.scene.extent = {param:'extent'}
    lesson.question = {kind:'distance',actorId:'car',minutes:{param:'time'}}
    const path = solve(lesson)
    expect(path).toMatchObject({answer:'10 км', evidence:{kind:'velocityArea'}})
    expect(path.steps.some(s => s.model?.title === 'Путь по участкам графика')).toBe(true)
    lesson.question = {kind:'averageSpeed',actorId:'car',fromMinutes:'0',toStageId:'end'}
    expect(solve(lesson)).toMatchObject({answer:'5 км/ч', evidence:{kind:'velocityArea'}})
  })

  it('uses only the selected actor graph over the requested interval', () => {
    const lesson = singleLeg('m/s','10','0','1')
    const other = {...lesson.scene.actors[0], id:'other',stages:[{id:'plain',start:{kind:'time' as const,minutes:'0'},rate:'0'}]}
    lesson.scene.actors.push(other)
    lesson.question = {kind:'distance',actorId:'other',minutes:'1'}
    expect(solve(lesson)).toMatchObject({status:'unsupported'})
    lesson.question = {kind:'distance',actorId:'car',minutes:'2'}
    expect(solve(lesson)).toMatchObject({status:'unsupported', steps:[{body:expect.stringContaining('на всём промежутке')}]})
    lesson.question = {kind:'distance',actorId:'car',minutes:'0'}
    expect(solve(lesson)).toMatchObject({answer:'0 м'})
    lesson.scene.actors[0].initial = '9'
    expect(solve(lesson).status).toBe('inconsistent')
  })
})
