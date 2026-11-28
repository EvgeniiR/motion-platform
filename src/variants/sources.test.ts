import { describe, expect, it } from 'vitest'
import { catalog, generateStatement } from '../content/catalog'
import { generatedStatementNodes } from '../content/statement'
import { resolveStatement } from '../content/statementBindings'
import { conventionalClockStart } from '../domain/clock'
import type { Lesson } from '../domain/model'
import { validateLesson } from '../domain/validation'
import { solve } from '../solver/solve'
import { variantInputs, varyLesson } from './sources'

function fixture(id: string): Lesson {
  const renamed = structuredClone(catalog.find(lesson => lesson.id === id)!)
  renamed.id = 'own lesson'
  return renamed
}
const ids = (lesson: Lesson) => variantInputs(lesson).map(row => row.id)

describe('independent classroom givens', () => {
  it('opens every catalogue family from lesson data and preserves it under an exact identity assignment', () => {
    for (const lesson of catalog) {
      const inputs = variantInputs(lesson)
      expect(inputs.length, lesson.id).toBeGreaterThan(0)
      expect(new Set(inputs.map(i => i.id)).size).toBe(inputs.length)
      const values = Object.fromEntries(inputs.map(i => [i.id, i.value]))
      expect(varyLesson(lesson, values)).toEqual(lesson)
    }
  })

  it('changes a linked mixed-unit speed at its definition and preserves the hidden length', () => {
    const base = fixture('train-length-observation')
    const hidden = structuredClone(base.parameters[0])
    const changed = varyLesson(base, {'parameter:train-speed':'64,8'})
    expect(changed.parameters[1].value).toBe('324/5')
    expect(changed.scene.actors[0].stages[0].rate).toEqual({param:'train-speed'})
    expect(changed.parameters[0]).toEqual(hidden)
    expect(solve(changed)).toMatchObject({status:'solved', answer:'360 м'})
    expect(base.parameters[1].value).toBe('54')
    expect(ids(base)).not.toContain('parameter:train-length')
    expect(() => varyLesson(base, {'parameter:train-length':'500'})).toThrow()
  })

  it('moves a real clock by a single wall-clock reading, including noon and mixed units', () => {
    const base = fixture('clock-right-angle')
    base.scene.unit = 'turn'
    base.scene.period = 'hour'
    if (base.question.kind === 'firstCoincidence') base.question.separation = '1/4'
    base.scene.extent = {param:'revolution'}
    base.parameters = [{id:'revolution', label:'Полный оборот', given:true, value:'360', unit:'°'}]
    base.scene.actors[0].initial = '1/4'
    base.scene.actors[0].stages[0].rate = '1/12'
    base.scene.actors[1].stages[0].rate = '1'
    validateLesson(base)
    expect(ids(base)).toEqual(['clock:start'])
    const changed = varyLesson(base, {'clock:start':'37'})
    expect(conventionalClockStart(changed)).toBe('12:37')
    expect(conventionalClockStart(varyLesson(changed, {'clock:start':'0'}))).toBe('12:00')
    expect(conventionalClockStart(base)).toBe('3:00')
    for (const bad of ['720', '-1', '121/2']) expect(() => varyLesson(base, {'clock:start':bad})).toThrow()
  })

  it('rebuilds a graph from the shared vertex, maintaining both slopes, the stop and the linked sentence', () => {
    const base = fixture('road-graph-cyclist')
    const statement = {version:1 as const, nodes:generatedStatementNodes(base)}
    const changed = varyLesson(base, {'graph:out:to':'6', 'graph:out:minutes':'12'})
    validateLesson(changed)
    expect(changed.scene.actors[0].stages.map(s => s.rate)).toEqual(['20','0','-42','0'])
    expect(resolveStatement({lesson:changed, statement}).text).toContain('(12 мин, 6 км), (20 мин, 6 км)')
    expect(solve(changed)).toMatchObject({status:'solved', answer:'20 км/ч'})
    expect(() => varyLesson(base, {'graph:out:to':'1'})).toThrow()
    expect(() => varyLesson(base, {'graph:out:minutes':'25'})).toThrow()
    expect(ids(base)).toEqual(['graph:out:minutes', 'graph:out:to'])
  })

  it('reads direct observation values, independent experiment times and elapsed event givens', () => {
    const observations = fixture('lake-crossing')
    const observed = varyLesson(observations, {'observation:first-sighting:value':'2'})
    expect(observed.parameters).toEqual(observations.parameters)
    expect(solve(observed).answer).toBe('12 км')

    const pipes = fixture('tank-compared-inlets')
    const changed = varyLesson(pipes, {'work:north-alone:value':'1'})
    expect(solve(changed)).toMatchObject({status:'solved', answer:'60 мин'})
    expect(generateStatement(changed)).toContain('1 ч')
    expect(ids(changed)).toEqual(['work:north-alone:value', 'work:both-inlets:value'])

    const trip = fixture('river-current-from-return')
    trip.eventFacts = [{id:'logbook', kind:'elapsed', fromStageId:'depart', toStageId:'arrive-home', minutes:'340'}]
    const sailed = varyLesson(trip, {'event:logbook:minutes':'308', 'parameter:dwell':'8'})
    expect(sailed.scene.actors[0].stages[2].start).toEqual({kind:'afterPrevious', minutes:{param:'dwell'}})
    expect(solve(sailed)).toMatchObject({status:'solved', answer:'3 км/ч'})
    expect(ids(trip)).not.toContain('parameter:voyage')
    expect(ids(trip)).not.toContain('parameter:current')
  })

  it('uses bare equation totals without making formula factors or solver samples editable', () => {
    const base = fixture('lake-crossing')
    base.observations = []
    base.relations = [{id:'measured', left:{op:'mul', left:{param:'boat-speed'}, right:'2'}, right:'24', unit:'km/h'}]
    base.question = {kind:'parameter', paramId:'boat-speed'}
    const changed = varyLesson(base, {'relation:measured:right':'30'})
    expect(changed.relations![0].left).toEqual(base.relations[0].left)
    expect(solve(changed)).toMatchObject({status:'solved', answer:'15 км/ч'})
    expect(ids(base)).toEqual(['relation:measured:right'])
  })

  it('respects full-tank coupling, mixed source units and a separately stated work target', () => {
    const tank = fixture('tank-valves')
    tank.scene.extent = '60'
    tank.question = {kind:'stockTarget', target:'60.0'}
    expect(varyLesson(tank, {'scene:extent':'75'}).question).toEqual({kind:'stockTarget', target:'75'})
    tank.scene.extent = {param:'tank-volume'}
    tank.parameters[0].unit = 'mL'
    tank.parameters[0].value = '60000'
    expect(ids(tank)).not.toContain('parameter:tank-volume')
    expect(ids(tank)).not.toContain('question:target')
    const work = fixture('shared-order')
    work.scene.extent = '60'
    expect(ids(work)).not.toContain('scene:extent')
    expect(ids(work)).toContain('parameter:order-size')
  })

  it('enforces authored domains and keeps structural zero starts, rests and flow directions', () => {
    const road = fixture('road-second-checkpoint')
    road.parameters[0].domain = {min:'8', max:'24', maxExclusive:true}
    expect(() => varyLesson(road, {'parameter:outbound':'24'})).toThrow()
    expect(() => varyLesson(road, {'parameter:inbound':'-18'})).toThrow()
    expect(ids(road)).not.toContain('landmark:camp:at')
    expect(ids(road)).not.toContain('stage:rest:rate')
    const ring = fixture('ring-repeated-meetings')
    const changed = varyLesson(ring, {'scene:extent':'900', 'stage:second-start:rate':'-150'})
    expect(changed.scene.duration).toBe(ring.scene.duration)
    expect(solve(changed).status).toBe('solved')
  })
})
