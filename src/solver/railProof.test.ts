import {afterEach, describe, expect, it} from 'vitest'
import { catalog } from '../content/catalog'
import { setAppLocale } from '../i18n/locale'
import { waterRail } from '../content/taskbook/waterRail'
import { solve } from './solve'

const named = (id:string) => structuredClone(catalog.find(l => l.id === id)!)
afterEach(() => setAppLocale('ru'))

describe('railway derivations use the timed motion and real geometry', () => {
  it('subtracts the two full passages, preserving changed time units and either question', () => {
    const lesson = waterRail({id:'different-id',title:'',family:'rail-two-crossings',question:'speed',
      givens:{firstObstruction:150,secondObstruction:450,firstSeconds:25,secondSeconds:40},answer:{value:'0',unit:''}})
    Object.assign(lesson.parameters.find(p => p.id === 'secondSeconds')!,{value:'3/4',unit:'min'})
    const proof = solve(lesson)
    expect(proof.answer).toBe('54 км/ч')
    expect(proof.steps[0].body).toContain('0,75 мин = 45 с')
    expect(proof.steps[0].model).toMatchObject({
      columns:['Путь до полного выхода, м', 'Длительность, с'],
      rows:[{values:['L + 150','25']}, {values:['L + 450','45']}],
    })
    expect(proof.steps.at(-1)?.body).toContain('15 × 3,6 = 54 км/ч')
    expect(proof.steps.map(s => s.body).join(' ')).toContain('300 ÷ 20 = 15 м/с')
    lesson.question = {kind:'parameter',paramId:'trainLength'}
    const reversed = solve(lesson)
    expect(reversed.steps.at(-1)?.body).toContain('375 − 150 = 225 м')
    expect(reversed.steps[0].model).toEqual(proof.steps[0].model)
    lesson.relations!.reverse()
    lesson.parameters.filter(p => !p.given).forEach(p => p.value = '999')
    expect(solve(lesson).steps.at(-1)?.body).toContain('375 − 150 = 225 м')
  })

  it.each([[true,48,84, 'subtract'], [false,48,84,'add']] as const)('uses both signed velocities (%s)', (sameDirection,firstSpeed,secondSpeed,operation) => {
    setAppLocale('en')
    const lesson = waterRail({id:'custom',title:'',family:'rail-train-crossing',question:'firstLength',
      givens:{firstSpeed,secondSpeed,secondLength:80,seconds:36,sameDirection},answer:{value:'0',unit:''}})
    const result = solve(lesson)
    expect(result.status).toBe('solved')
    expect(result.steps[0].body).toContain(operation === 'subtract' ? '84 − 48' : '84 + 48')
    expect(result.steps[0].body).toContain((sameDirection ? '36' : '132') + ' × 1000 ÷ 3600')
    expect(result.steps[1].body).toContain('The relative displacement during the passage')
    expect(result.steps[1].body).toContain('combined length of both trains')
    expect(result.steps.slice(0,2)).toEqual([
      expect.objectContaining({moment:{minutes:'0',caption:result.steps[0].title}}),
      expect.objectContaining({moment:{minutes:'3/5',caption:result.steps[1].title}}),
    ])
    expect(result.steps[2].body).toContain('“Второй поезд” is 80 m')
    expect(result.equationAlternative).toBe(true)
    expect(result.equationSteps?.[0].model?.rows).toMatchObject([
      {values:['40/3','40/3 × 36 = 480','36']},
      {values:['70/3','70/3 × 36 = 840','36']},
    ])
    expect(result.equationSteps?.[1].body).toContain(sameDirection ? 'L + 80 = 840 − 480 = 360' : 'L + 80 = 840 + 480 = 1320')
    // The arithmetic equality alone no longer describes first contact in this scene.
    lesson.scene.actors[1].initial = '2000'
    expect(solve(lesson).steps.some(step => step.body.includes('combined length of both trains'))).toBe(false)
  })

  it('recognizes a mirrored single-train passage and an equivalent change of units', () => {
    const lesson = named('ege-rail-passage-02')
    const [train] = lesson.scene.actors
    train.initial = {op:'sub',left:train.length!,right:train.initial}
    train.stages[0].rate = {op:'sub',left:'0',right:train.stages[0].rate}
    for (const mark of lesson.scene.landmarks) mark.at = {op:'sub',left:'0',right:mark.at}
    Object.assign(lesson.parameters.find(p => p.id === 'seconds')!,{value:'43/60',unit:'min'})
    const solved = solve(lesson)
    expect(solved.answer).toBe('380 м')
    expect(solved.steps).toHaveLength(2)
    expect(solved.steps[0].body).toContain('43/60 мин = 43 с')
    expect(solved.steps[0].body).toContain('прошла от начала участка 20 × 43 = 860 м')
    expect(solved.steps[1].body).toContain('860 − 480 = 380 м')
  })

  it('does not turn a second speed stage into a constant-speed passage', () => {
    const lesson = named('ege-rail-passage-02')
    const stages = lesson.scene.actors[0].stages
    stages.push({id:'brake',start:{kind:'time',minutes:'1'},rate:'1'})
    expect(solve(lesson).steps.some(step => step.title === 'Какой путь прошёл поезд?')).toBe(false)
  })

  it('preserves the actual departure and the proved event after a route edit', () => {
    setAppLocale('en')
    const lesson = named('practice-route-rail-midpoint')
    lesson.parameters.find(p => p.id === 'distance')!.value = '360'
    const edited = solve(lesson)
    expect(edited.answer).toBe('72 km/h')
    expect(edited.steps[0].body).toContain('360 ÷ 2 = 180 km')
    expect(edited.steps.at(-1)?.moment).toMatchObject({minutes:'180',markId:'midpoint'})
    const freight = solve(named('practice-route-rail-freight'))
    expect(freight.steps[0].body).toContain('400 m/min = 24 km/h')
    expect(freight.steps[1].model).toMatchObject({
      rows:[{values:['x','144','144/x']}, {values:['x + 24','144','144/(x + 24)']}],
    })
    expect(freight.steps.at(-1)?.body).toContain('3 − 2 = 1 h')
  })
})
