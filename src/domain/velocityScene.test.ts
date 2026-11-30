import { describe, expect, it } from 'vitest'
import { exerciseById } from '../content/exercises'
import { solve } from '../solver/solve'
import { projectGraphMotion } from './graphSegment'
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
    const model = result.steps[0].model
    expect(model?.rows.map(row => row.values[1])).toEqual(['1','3','4','2'])
    expect(model?.rows[0].values[0]).toContain('постоянной скоростью')
    expect(model?.rows[1].values[0]).toContain('скорость равна нулю')
  })

  it('explains edited hourly descriptions using the graph values and the part of each segment inside the hour', () => {
    const lesson = structuredClone(exerciseById.get('exercise-speed-chart')!.lesson)
    const times = new Map([['75','78'], ['105','108'], ['120','115'], ['150','155'], ['210','213']])
    const speeds = new Map([['20','22'], ['80','85']])
    for (const stage of lesson.scene.actors[0].stages) {
      if (!stage.graph || stage.start.kind !== 'time' || typeof stage.start.minutes !== 'string') continue
      stage.start.minutes = times.get(stage.start.minutes) ?? stage.start.minutes
      const graph = stage.graph
      graph.endMinutes = times.get(graph.endMinutes) ?? graph.endMinutes
      graph.from = speeds.get(graph.from) ?? graph.from
      graph.to = speeds.get(graph.to) ?? graph.to
    }
    const result = solve(projectGraphMotion(lesson))
    expect(result).toMatchObject({status:'solved', answerKey:'1342'})
    const explanations = result.steps[0].model?.rows.map(row => row.values[0])
    expect(explanations?.[0]).toMatch(/78 до 108 мин.*22 км\/ч/u)
    expect(explanations?.[1]).toContain('120 до 155 мин')
    expect(explanations?.[2]).toMatch(/213 мин.*85 км\/ч/u)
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
