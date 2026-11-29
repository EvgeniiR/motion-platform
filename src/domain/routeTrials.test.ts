import { describe, expect, it } from 'vitest'
import { catalog } from '../content/catalog'
import { builtinDocument } from '../content/taskbookMetadata'
import { decodeLessonDocument } from '../library/storage'
import { createTaskSnapshot, decodeTaskSnapshot, openTaskCopy } from '../sharing/snapshot'
import { variantBasis } from '../variants/model'
import { differentRouteTrials, routeTrialGroups } from './routeTrials'

const named = catalog.find(lesson => lesson.id === 'road-training-two-meetings')!

describe('route trial membership', () => {
  it('groups a pair in each trial even if actor order is interleaved', () => {
    const scene = structuredClone(named.scene)
    const [one,two,three,four] = scene.actors
    scene.actors = [one,three,two,four]
    expect(routeTrialGroups(scene).map(run => run.map(a => a.id))).toEqual([[one.id,two.id],[three.id,four.id]])
    expect(differentRouteTrials(scene,one.id,two.id)).toBe(false)
    expect(differentRouteTrials(scene,one.id,four.id)).toBe(true)
    expect(differentRouteTrials(scene,three.id,four.id)).toBe(false)
  })

  it('preserves independent runs through private and public documents and requires compatible decoders', () => {
    const doc = builtinDocument(structuredClone(named))
    const snapshot = createTaskSnapshot(doc, {publicIllustrations:Object.fromEntries(
      doc.lesson.parameters.filter(p => !p.given).map(p => [p.id,p.value]))})
    expect(doc.version).toBe(9)
    expect(snapshot.version).toBe(7)
    expect(() => decodeLessonDocument({...doc,version:8})).toThrow()
    expect(() => decodeTaskSnapshot({...snapshot,version:6})).toThrow()
    for (const copied of [decodeLessonDocument(doc), openTaskCopy(decodeTaskSnapshot(snapshot))])
      expect(copied.lesson.scene.actors.map(a => a.trialId)).toEqual(named.scene.actors.map(a => a.trialId))
    const before = variantBasis(doc)
    doc.lesson.scene.actors[0].trialId = 'Ещё один план'
    expect(variantBasis(doc)).not.toBe(before)
  })
})
