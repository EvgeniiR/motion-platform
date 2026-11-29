import { describe, expect, it } from 'vitest'
import { exerciseById } from '../content/exercises'
import { solve } from '../solver/solve'
import type { Lesson } from './model'
import { compileScene } from './simulation'
import { velocityReadings, velocitySceneUnits } from './velocityScene'

function readings(lesson: Lesson) {
  const simulation = compileScene(lesson)
  const units = velocitySceneUnits(lesson.scene)!
  const projection = velocityReadings(units,simulation)
  return {units, knots:projection.distanceKnots.map(String),
    read: (time:string, metric:'position'|'distance'|'rate') => projection.read(simulation.stateAt(time),0,metric).toString()}
}

describe('velocity scenes', () => {
  it('keeps the given speed profile and integrates its exact distance in kilometers', () => {
    const lesson = exerciseById.get('exercise-speed-chart')!.lesson
    const {read,units} = readings(lesson)
    expect(units).toMatchObject({speed:'km/h', distance:'km', acceleration:'km/h/min'})
    expect(read('30','distance')).toBe('10')
    expect(read('240','distance')).toBe('130')
    expect(read('255','position')).toBe('30')
    expect(read('255','distance')).toBe('555/4')
    expect(read('255','rate')).toBe('-2/3')
    expect(read('300','rate')).toBe('-2/3')
    const result = solve(lesson)
    expect(result).toMatchObject({status:'solved', answerKey:'1342'})
    expect(result.steps).toHaveLength(4)
    expect(result.steps[0].body).toContain('постоянной скоростью')
    expect(result.steps[1].body).toContain('скорость равна нулю')
  })

  it('converts seconds to minutes and splits the integral at a velocity reversal', () => {
    const lesson: Lesson = {id:'reversal',title:'Velocity reversal',parameters:[], question:{kind:'custom',text:'What is the speed?'},
      scene:{environment:'road',unit:'m/s',period:'minute',extent:'10',duration:'1/2',landmarks:[],actors:[
        {id:'car',name:'Vehicle',glyph:'marker',color:'#18786e',initial:'10',stages:[{id:'brake',start:{kind:'time',minutes:'0'},rate:'-40'}]},
      ]}}
    const {units,knots,read} = readings(lesson)
    expect(units).toMatchObject({speed:'m/s', distance:'m', acceleration:'m/s/min'})
    expect(knots).toEqual(['0','1/4','1/2'])
    expect(read('1/8','distance')).toBe('225/4')
    expect(read('3/8','distance')).toBe('375/4')
    expect(read('1/2','distance')).toBe('150')
    expect(read('1/2','position')).toBe('-10')
  })

  it('reads the formula-based acceleration and braking scenes in their path units', () => {
    const acceleration = readings(exerciseById.get('exercise-acceleration-distance')!.lesson)
    const braking = readings(exerciseById.get('exercise-braking-time')!.lesson)
    expect(acceleration.units.distance).toBe('km')
    expect(braking.units.distance).toBe('m')
    expect(acceleration.read('4/5','position')).toBe('120')
    expect(acceleration.read('4/5','distance')).toBe('4/5')
    expect(braking.read('1/10','position')).toBe('6')
    expect(braking.read('1/10','distance')).toBe('90')
  })

  it('leaves the coordinate and stock scene units unchanged', () => {
    expect(velocitySceneUnits({environment:'road',unit:'km',period:'hour'})).toBeUndefined()
    expect(velocitySceneUnits({environment:'work',unit:'item',period:'hour'})).toBeUndefined()
  })
})
