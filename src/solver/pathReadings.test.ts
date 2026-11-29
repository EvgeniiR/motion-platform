import {describe,expect,it} from 'vitest'
import type {Lesson, Observation} from '../domain/model'
import {project} from './facts'
import {pathReadingRoots} from './pathReadings'
import {resolveScene} from './sceneInference'
import {solve} from './solve'

function measuredRiver(): Lesson {
  return {id:'odometer',title:'Путь лодки',parameters:[
    {id:'c',label:'c',unit:'km/h',value:'4',given:false,domain:{min:'0',max:'10'}},
  ],scene:{environment:'river',unit:'km',period:'hour',extent:'12',duration:'60',current:{param:'c'},landmarks:[],
    actors:[{id:'v',name:'Лодка',glyph:'boat',initial:'4',color:'#316c8f',stages:[
      {id:'rowing',start:{kind:'time',minutes:'0'},rate:'-5'},
    ]}]},observations:[{id:'meter',quantity:{kind:'distance',actorId:'v'},minutes:'60',value:'2'}],
    question:{kind:'parameter',paramId:'c'}}
}

describe('exact branches for one unknown signed displacement of a measured path', () => {
  it('admits both shore directions for a single hull heading, independently of any trial current', () => {
    const lesson = measuredRiver()
    for (const trial of ['3','4','7','42/5']) {
      lesson.parameters[0].value = trial
      expect(pathReadingRoots(project(lesson))!.roots.map(String)).toEqual(['7','3'])
      const result = solve(lesson)
      expect(result.status).toBe('underdetermined')
      expect(result.steps.map(s => s.body).join(' ')).toContain('|c − 5| = 2')
      expect(resolveScene(lesson).kind).toBe('underdetermined')
    }
    lesson.question = {kind:'distance',actorId:'v',minutes:'60'}
    expect(solve(lesson).status).toBe('solved')
    expect(solve(lesson).answer).toContain('2 км')
  })

  it.each([['6','7'],['2','3']])('selects the signed branch ending at %s km even when the odometer is read first', (end,current) => {
    const lesson = measuredRiver()
    const coordinate: Observation = {id:'coordinate',quantity:{kind:'position',actorId:'v'},minutes:'60',value:end}
    for (const observations of [[...lesson.observations!,coordinate],[coordinate,...lesson.observations!]]) {
      lesson.observations = observations
      expect(solve(lesson).answer).toBe(current + ' км/ч')
      const scene = resolveScene(lesson)
      expect(scene.kind).toBe('absolute')
      if (scene.kind === 'absolute') {
        const boat = scene.simulation.stateAt(60).actors[0]
        expect(boat.position.toString()).toBe(end)
        expect(boat.distance.toString()).toBe('2')
      }
    }
    coordinate.value = '4'
    expect(solve(lesson).status).toBe('inconsistent')
  })

  it('converts both roots back to the authored units and uses the boat’s own experiment current', () => {
    const lesson = measuredRiver()
    lesson.parameters[0].unit = 'm/min'
    lesson.parameters[0].domain = {min:'0',max:'200'}
    lesson.scene.actors[0].current = {param:'c'}
    lesson.scene.current = '0'
    expect(pathReadingRoots(project(lesson))!.roots.map(String)).toEqual(['350/3','50'])
    lesson.parameters[0].domain.max = '110'
    expect(solve(lesson).answer).toBe('50 м/мин')
  })

  it('deduplicates the zero-displacement root and filters closed and open bounds', () => {
    const lesson = measuredRiver()
    lesson.parameters[0].domain = {min:'3',max:'7',maxExclusive:true}
    expect(solve(lesson).answer).toBe('3 км/ч')
    lesson.parameters[0].domain.minExclusive = true
    expect(solve(lesson).status).toBe('inconsistent')
    expect(resolveScene(lesson).kind).toBe('inconsistent')
    lesson.observations![0].value = '0'
    expect(pathReadingRoots(project(lesson))!.roots.map(String)).toEqual(['5'])
    expect(solve(lesson).answer).toBe('5 км/ч')
  })

  it('subtracts known absolute path and keeps one leg across a second participant’s switch', () => {
    const lesson = measuredRiver()
    lesson.scene.environment = 'road'
    delete lesson.scene.current
    lesson.scene.duration = '80'
    const boat = lesson.scene.actors[0]
    boat.glyph = 'runner'
    boat.stages = [{id:'out',start:{kind:'time',minutes:'0'},rate:'-6'},
      {id:'change',start:{kind:'time',minutes:'20'},rate:{op:'sub',left:{param:'c'},right:'5'}}]
    lesson.scene.actors.push({id:'other',name:'Другой участник',initial:'0',glyph:'runner',color:'gray',
      stages:[{id:'other-start',start:{kind:'time',minutes:'40'},rate:'3'}]})
    Object.assign(lesson.observations![0],{minutes:'80',value:'5'})
    expect(pathReadingRoots(project(lesson))!.roots.map(String)).toEqual(['8','2'])
    expect(solve(lesson).status).toBe('underdetermined')
    lesson.observations![0].value = '1'
    expect(solve(lesson).status).toBe('inconsistent')
    // Both sections now depend on c and may reverse independently.
    boat.stages[0].rate = {op:'sub',left:{param:'c'},right:'1'}
    expect(pathReadingRoots(project(lesson))).toBeUndefined()
  })
})
