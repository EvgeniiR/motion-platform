import { describe, expect, it } from 'vitest'
import { illustrationIssues } from '../../domain/illustration'
import { compileScene } from '../../domain/simulation'
import { decodeLessonDocument, requiredLessonDocumentVersion } from '../../library/storage'
import { solve } from '../../solver/solve'
import { resolveScene } from '../../solver/sceneInference'
import { openTaskCopy, createTaskSnapshot } from '../../sharing/snapshot'
import { linearRelationsCases } from './linearRelations'

function build(sourceId: string) {
  return linearRelationsCases.find(item => item.sourceIds.includes(sourceId))!.build()
}

describe('linear-route teaching examples', () => {
  it.each([
    ['reshu-profile-99592', '6 ч', 'meeting', '126', '7 ч'],
    ['reshu-profile-323850', '5 км/ч', 'distance', '24', '6 км/ч'],
    ['reshu-profile-549340', '12 км', 'elapsed', '20', '8 км'],
    ['reshu-basic-533039', '14 км/ч', 'increase', '3', '12 км/ч'],
  ])('proves the requested quantity for %s from editable givens', (id, answer, key, value, changed) => {
    const lesson = build(id)
    expect(illustrationIssues(lesson, compileScene(lesson))).toEqual([])
    expect(solve(lesson)).toMatchObject({status:'solved', answer})
    expect(solve(lesson).steps.length).toBeGreaterThan(0)
    const content = {lesson, notes:[]}
    const doc = decodeLessonDocument({...content, version:requiredLessonDocumentVersion(content)})
    expect(solve(doc.lesson).answer).toBe(answer)
    const illustrations = Object.fromEntries(lesson.parameters.filter(p => !p.given).map(p => [p.id,p.value]))
    const copy = openTaskCopy(createTaskSnapshot(doc, {publicIllustrations:illustrations}))
    expect(solve(copy.lesson).answer).toBe(answer)
    const edited = copy.lesson
    edited.parameters.find(p => p.id === key)!.value = value
    expect(solve(edited)).toMatchObject({status:'solved', answer:changed})
    expect(resolveScene(edited).kind).toBe('absolute')
  })

  it('uses normalized positions for an unknown route length and reaches both towns', () => {
    const sim = compileScene(build('reshu-profile-99592'))
    expect(sim.stateAt('90').actors.map(a => a.position.toString())).toEqual(['75','75'])
    expect(sim.events.filter(e => e.stageId.endsWith('-arrives')).map(e => e.time.toString())).toEqual(['120','360'])
  })

  it('switches from climbing to descending at the saddle and stops at the shelter', () => {
    const sim = compileScene(build('reshu-basic-530232'))
    const peak = sim.stateAt('180').actors[0]
    expect([peak.position.toString(), peak.rate.toString()]).toEqual(['9','5'])
    expect(sim.stateAt('300').actors[0].position.toString()).toBe('19')
  })

  it('rejects a descent duration longer than the whole hike and incompatible training times', () => {
    const hike = build('reshu-profile-323850')
    hike.parameters.find(p => p.id === 'descentTime')!.value = '6'
    expect(solve(hike).status).toBe('inconsistent')
    const training = build('reshu-basic-533039')
    training.parameters.find(p => p.id === 'factor')!.value = '1'
    expect(solve(training).status).toBe('inconsistent')
  })

  it('keeps both training plans at their distinct meeting points', () => {
    const sim = compileScene(build('reshu-basic-533039'))
    expect(sim.stateAt('120').actors.map(a => a.position.toString())).toEqual(['32','62','34','34'])
    expect(sim.stateAt('180').actors.map(a => a.position.toString())).toEqual(['48','48','34','34'])
  })
})
