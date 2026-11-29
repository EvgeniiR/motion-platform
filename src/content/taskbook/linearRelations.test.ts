import { describe, expect, it } from 'vitest'
import { illustrationIssues } from '../../domain/illustration'
import { compileScene } from '../../domain/simulation'
import { decodeLessonDocument, requiredLessonDocumentVersion } from '../../library/storage'
import { solve } from '../../solver/solve'
import { resolveScene } from '../../solver/sceneInference'
import { meetingPlanEnds } from '../../solver/meetingPlans'
import { openTaskCopy, createTaskSnapshot } from '../../sharing/snapshot'
import { linearRelationsCases } from './linearRelations'

function build(id: string) {
  return linearRelationsCases.find(item => item.id === id)!.build()
}

describe('linear-route teaching examples', () => {
  it.each([
    ['road-courier-rider-duration', '6 ч', 'meeting', '126', '7 ч'],
    ['road-saddle-descent', '5 км/ч', 'distance', '24', '6 км/ч'],
    ['road-gap-after-pass', '12 км', 'elapsed', '20', '8 км'],
    ['road-training-two-meetings', '14 км/ч', 'increase', '3', '12 км/ч'],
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
    const sim = compileScene(build('road-courier-rider-duration'))
    expect(sim.stateAt('90').actors.map(a => a.position.toString())).toEqual(['75','75'])
    expect(sim.events.filter(e => e.stageId.endsWith('-arrives')).map(e => e.time.toString())).toEqual(['120','360'])
  })

  it('switches from climbing to descending at the saddle and stops at the shelter', () => {
    const sim = compileScene(build('road-saddle-descent'))
    const peak = sim.stateAt('180').actors[0]
    expect([peak.position.toString(), peak.rate.toString()]).toEqual(['9','5'])
    expect(sim.stateAt('300').actors[0].position.toString()).toBe('19')
  })

  it('rejects a descent duration longer than the whole hike and incompatible training times', () => {
    const hike = build('road-saddle-descent')
    hike.parameters.find(p => p.id === 'descentTime')!.value = '6'
    expect(solve(hike).status).toBe('inconsistent')
    const training = build('road-training-two-meetings')
    training.parameters.find(p => p.id === 'factor')!.value = '1'
    expect(solve(training).status).toBe('inconsistent')
  })

  it('keeps both training plans at their distinct meeting points', () => {
    const sim = compileScene(build('road-training-two-meetings'))
    expect(sim.stateAt('120').actors.map(a => a.position.toString())).toEqual(['32','62','34','34'])
    expect(sim.stateAt('180').actors.map(a => a.position.toString())).toEqual(['48','48','34','34'])
  })

  it('recognizes the comparison endpoints in both named and legacy unnamed trials', () => {
    const lesson = build('road-training-two-meetings')
    for (const legacy of [false, true]) {
      if (legacy) lesson.scene.actors.forEach(actor => { delete actor.trialId })
      const ends = meetingPlanEnds(lesson, compileScene(lesson))
      expect(lesson.scene.actors.map(actor => ends.get(actor.id)?.time.toString())).toEqual(['180','180','120','120'])
    }
  })

  it('preserves a later authored measurement and stages after a meeting', () => {
    const lesson = build('road-training-two-meetings')
    lesson.observations = [{id:'held-point', quantity:{kind:'position', actorId:'alternate-olya'}, minutes:'150', value:'34'}]
    const observed = meetingPlanEnds(lesson, compileScene(lesson))
    expect(observed.has('actual-olya')).toBe(true)
    expect(observed.has('alternate-olya')).toBe(false)
    expect(observed.has('alternate-timur')).toBe(false)

    lesson.scene.actors[2].stages.push({id:'ride-after-rest', start:{kind:'time', minutes:'150'}, rate:'7'})
    expect(meetingPlanEnds(lesson, compileScene(lesson)).size).toBe(0)
  })
})
