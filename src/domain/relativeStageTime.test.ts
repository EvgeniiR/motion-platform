import { describe, expect, it } from 'vitest'
import { catalog } from '../content/catalog'
import { generateStatement, generatedStatementNodes } from '../content/statement'
import { resolveStatementAtom } from '../content/statementNodes'
import { parameterUses } from '../app/authoringNavigation'
import { timedStopStages } from '../app/timedStop'
import { decodeLessonDocument } from '../library/storage'
import { createTaskSnapshot, decodeTaskSnapshot, openTaskCopy } from '../sharing/snapshot'
import { project } from '../solver/facts'
import { premises } from '../solver/intervals'
import { absoluteScene } from '../solver/sceneProjection'
import { resolveScene } from '../solver/sceneInference'
import { solve } from '../solver/solve'
import type { Lesson } from './model'
import { compileScene } from './simulation'
import { validateLesson } from './validation'

function trip(): Lesson {
  const lesson = structuredClone(catalog.find(task => task.id === 'river-pier-return')!)
  lesson.scene.duration = '400'
  lesson.scene.extent = '36'
  lesson.scene.landmarks[1].at = '36'
  lesson.parameters.find(p => p.id === 'still-water')!.value = '15'
  Object.assign(lesson.parameters.find(p => p.id === 'dwell')!, {unit:'h', value:'2/3'})
  lesson.scene.actors.push({id:'raft', name:'Плот', glyph:'raft', color:'#123456', initial:'0', stages:[
    {id:'drift', start:{kind:'time', minutes:'0'}, rate:'0'},
    {id:'raft-reading', start:{kind:'time', minutes:'135'}, rate:'0'},
  ]})
  return lesson
}

describe('a stage timed from the preceding transition', () => {
  it('uses actual dock arrival, keeps the boat moored and the raft drifting, and resumes after the stated duration', () => {
    const lesson = trip()
    for (const [pier, speed, dock, leave, home] of [
      ['36','15','120','160','340'], ['18','15','60','100','190'], ['18','21','45','85','145'],
    ]) {
      lesson.scene.landmarks[1].at = pier
      lesson.parameters.find(p => p.id === 'still-water')!.value = speed
      const simulation = compileScene(lesson)
      const proof = premises(project(lesson))
      expect(simulation.events.filter(event => event.actorId === 'boat').map(e => e.time.toString())).toEqual(['0',dock,leave])
      expect(proof.starts.get('inward')!.time.toString()).toBe(leave)
      const [mooredBoat, raftAtDock] = simulation.stateAt(dock).actors
      const [resumedBoat, raftAtDeparture] = simulation.stateAt(leave).actors
      expect([mooredBoat.position, mooredBoat.rate, resumedBoat.distance, resumedBoat.position].map(String)).toEqual([pier,'0',pier,pier])
      expect(String(raftAtDeparture.distance.sub(raftAtDock.distance))).toBe('2')
      expect(resumedBoat.rate.toString()).toBe(String(3 - Number(speed)))
      expect(solve(lesson)).toMatchObject({status:'solved', moment:{minutes:home}})
      expect(simulation.stateAt(home).actors[0].position.toString()).toBe('0')
    }
    const original = trip()
    for (const [minute, path] of [['119','35,7'],['120','36'],['159','36'],['160','36'],['161','36,2'],['340','72']]) {
      expect(solve({...original, question:{kind:'distance', actorId:'boat', minutes:minute}})).toMatchObject({status:'solved', answer:path + ' км'})
    }
  })

  it('orders a zero wait explicitly and preserves the collision check on independent legacy starts', () => {
    const lesson = trip()
    lesson.parameters.find(p => p.id === 'dwell')!.value = '0'
    const simulation = compileScene(lesson)
    const proof = premises(project(lesson))
    const sameInstant = simulation.events.filter(e => e.time.cmp(120) === 0).map(e => e.stageId)
    expect(sameInstant).toEqual(['moored','inward'])
    expect(simulation.knots.filter(t => t.cmp(120) === 0)).toHaveLength(1)
    expect(String(simulation.stateAt('120').actors[0].rate)).toBe('-12')
    expect(solve(lesson)).toMatchObject({status:'solved', moment:{minutes:'300'}})
    expect(() => compileScene({...lesson, scene:absoluteScene(project(lesson), proof)})).not.toThrow()
    lesson.scene.actors[0].stages[2].start = {kind:'time', minutes:'120'}
    expect(() => compileScene(lesson)).toThrow(/same instant/)
    expect(solve(lesson).status).toBe('inconsistent')
  })

  it('rejects absent anchors and invalid durations, and leaves an unreachable stage and its successors inactive', () => {
    const lesson = trip()
    const actor = lesson.scene.actors[0]
    actor.stages[0].start = {kind:'afterPrevious', minutes:'5'}
    expect(() => validateLesson(lesson)).toThrow(/preceding stage/)
    actor.stages[0].start = {kind:'time', minutes:'0'}
    for (const value of ['-1','1/0','Infinity']) {
      actor.stages[2].start = {kind:'afterPrevious', minutes:value}
      expect(() => validateLesson(lesson)).toThrow()
    }
    actor.stages[2].start = {kind:'afterPrevious', minutes:{param:'still-water'}}
    expect(() => validateLesson(lesson)).toThrow(/units/)
    actor.stages[2].start = {kind:'afterPrevious', minutes:'5'}
    lesson.scene.landmarks[1].at = '-36'
    expect(compileScene(lesson).unreached).toEqual(['moored','inward'])
    expect([...premises(project(lesson)).starts.keys()]).not.toContain('inward')
    expect(solve(lesson).status).toBe('unreachable')
  })

  it('keeps an undisclosed wait symbolic in the statement, solver and inferred scene', () => {
    const lesson = trip()
    const dwell = lesson.parameters.find(p => p.id === 'dwell')!
    Object.assign(dwell, {given:false, label:'τ', value:'54321'})
    const field = {kind:'stage', actorId:'boat', stageId:'inward', field:'start'} as const
    expect(resolveStatementAtom(lesson, field)).toMatchObject({status:'unknown', text:expect.stringContaining('τ')})
    expect(generateStatement(lesson)).not.toContain('54321')
    const before = solve(lesson)
    expect(['underdetermined','unsupported']).toContain(before.status)
    expect(['underdetermined','unsupported']).toContain(resolveScene(lesson).kind)
    dwell.value = '0'
    expect(solve(lesson)).toEqual(before)
    lesson.relations = [{id:'wait-given', left:{param:'dwell'}, right:'40', unit:'min'}]
    expect(solve(lesson)).toMatchObject({status:'solved', moment:{minutes:'340'}})
    expect(resolveScene(lesson).kind).toBe('absolute')
  })

  it('round-trips through private documents, live statement references and accepted public copies', () => {
    const lesson = trip()
    const statement = {version:1 as const, nodes:generatedStatementNodes(lesson)}
    const ref = {kind:'stage', actorId:'boat', stageId:'inward', field:'start'} as const
    expect(statement.nodes).toContainEqual(expect.objectContaining({kind:'reference', reference:ref}))
    expect(parameterUses(lesson,'dwell')).toContainEqual(expect.objectContaining({actor:'boat', path:'inward.minutes'}))
    const saved = decodeLessonDocument({version:3, lesson, statement, notes:[]})
    const accepted = openTaskCopy(decodeTaskSnapshot(JSON.parse(JSON.stringify(createTaskSnapshot(saved)))))
    expect(accepted.lesson.scene.actors[0].stages[2].start).toEqual({kind:'afterPrevious', minutes:{param:'dwell'}})
    const dwell = accepted.lesson.parameters.find(p => p.id === 'dwell')!
    Object.assign(dwell, {value:'30', unit:'min'})
    expect(resolveStatementAtom(accepted.lesson, ref).text).toContain('30 мин после начала стоянки')
    expect(solve(accepted.lesson)).toMatchObject({status:'solved', moment:{minutes:'330'}})
  })

  it('creates an editable stop and resumes a parameterized signed rate in the same medium', () => {
    const lesson = trip()
    const boat = lesson.scene.actors[0]
    const [stop, resume] = timedStopStages(boat.stages[0], 'river')
    expect(stop).toMatchObject({rate:'0', docked:true})
    expect(resume.rate).toEqual({param:'still-water'})
    stop.start = {kind:'reaches', actorId:'boat', markId:'island'}
    resume.start = {kind:'afterPrevious', minutes:'10'}
    boat.stages.splice(1, 2, stop, resume)
    expect(String(compileScene(lesson).stateAt(130).actors[0].rate)).toBe('18')
  })
})

