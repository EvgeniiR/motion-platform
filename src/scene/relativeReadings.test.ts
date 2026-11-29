import { expect, it } from 'vitest'
import { catalog } from '../content/catalog'
import { waterScenarios } from '../content/taskbook/waterScenarios'
import { q } from '../domain/rational'
import { resolveScene } from '../solver/sceneInference'
import { relativeSource } from './relativeReadings'
import { offersReadingChoice, statedReadings } from './statedReadings'

it('keeps the cargo geometry and stated clock but does not reinterpret shore observations in the moving frame', () => {
  const lesson = waterScenarios.find(s => s.id === 'sea-cargo-overtaking')!.build()
  lesson.parameters.find(p => p.id === 'difference')!.value = '27'
  lesson.parameters.find(p => p.id === 'gainRate')!.value = '73'
  lesson.parameters.find(p => p.id === 'elapsed')!.value = '10'
  lesson.scene.duration = '10'
  lesson.observations = [{id:'shore-start',quantity:{kind:'position',actorId:'fast'},minutes:'0',value:'100'}]
  const proof = resolveScene(lesson)
  if (proof.kind !== 'relative') throw new Error('Expected a common moving frame')
  const source = relativeSource(lesson,proof.referenceActorId)
  expect(offersReadingChoice(lesson,proof,source)).toBe(true)
  expect(source.openingClearance?.toString()).toBe('180')
  const stated = statedReadings(lesson,proof.simulation,undefined,true,source)
  expect(stated.events.find(e => e.stageId === 'final-reading')?.time.toString()).toBe('10')
  expect(stated.points).toEqual([expect.objectContaining({quantity:{kind:'position',actorId:'lead'},value:'0'})])
  expect(stated.actor('fast',q(10))?.commandedRate).toBe('? м/мин')
  expect(proof.simulation.stateAt(10).actors[1].rate.toString()).toBe('64')
  // An unrelated named length with the same number cannot identify a calculated clearance as a given.
  lesson.scene.actors[0].initial = '420'
  expect(relativeSource(lesson,proof.referenceActorId).openingClearance).toBeUndefined()
})

it('retains an explicitly stated signed advantage after cancellation and unit conversion', () => {
  const lesson = structuredClone(catalog.find(l => l.id === 'track-lap')!)
  const advantage = lesson.parameters.find(p => p.id === 'advantage')!
  advantage.value = '35/6'
  advantage.unit = 'm/s'
  lesson.scene.actors[1].stages[0].rate = {op:'sub',left:{param:'pace'},right:{param:'advantage'}}
  const source = relativeSource(lesson,'first')
  expect(source.needsDisclosure).toBe(false)
  expect(source.rate('second',q(5))?.toString()).toBe('-21')
})
