import { describe, expect, it } from 'vitest'
import { catalog } from './catalog'
import { generateStatement, generatedStatementNodes } from './statement'
import { resolveStatement, resolveStatementReference } from './statementBindings'
import { createTaskSnapshot, openTaskCopy } from '../sharing/snapshot'
import { solve } from '../solver/solve'
import { resolveScene } from '../solver/sceneInference'

function original(id: string) {
  return structuredClone(catalog.find(lesson => lesson.id === id)!)
}

describe('observed river return lessons', () => {
  it.each([
    ['river-current-from-return', 'current', '3', '340', 'voyage', '364', '5'],
    ['river-boat-from-raft', 'engine', '10', '330', 'path', '8', '14'],
  ])('derives the speed and the boat’s return from the observations in %s',
    (id, speed, expected, returned, measurement, changed, newSpeed) => {
      const lesson = original(id)
      const hidden = lesson.parameters.find(p => p.id === speed)!
      const condition = generateStatement(lesson)
      hidden.value = '7'
      expect(generateStatement(lesson)).toBe(condition)
      expect(solve(lesson)).toMatchObject({status:'solved', answer:expected + ' км/ч'})
      const scene = resolveScene(lesson)
      expect(scene.kind).toBe('absolute')
      if (scene.kind === 'absolute') {
        expect(scene.inferred[speed]).toBe(expected)
        expect(scene.simulation.events.find(event => event.stageId === 'arrive-home')?.time.toString()).toBe(returned)
      }
      lesson.parameters.find(p => p.id === measurement)!.value = changed
      expect(solve(lesson)).toMatchObject({status:'solved', answer:newSpeed + ' км/ч'})
    })

  it('asks for a signed current when the direction is no longer specified', () => {
    const lesson = original('river-current-from-return')
    delete lesson.parameters.find(p => p.id === 'current')!.domain
    expect(generateStatement(lesson)).toContain('Найдите направленную скорость течения c')
    expect(solve(lesson).status).toBe('underdetermined')
  })

  it('keeps the event itself bound in a public copy as actors, marks and measurements change', () => {
    const lesson = original('river-boat-from-raft')
    const doc = openTaskCopy(createTaskSnapshot({version: 3, lesson, notes: [], statement: {
      version: 1, nodes: generatedStatementNodes(lesson),
    }}, {publicIllustrations: {engine: '9'}}))
    const ref = {kind: 'eventFact' as const, factId: 'raft-at-return'}
    expect(doc.statement?.nodes).toContainEqual(expect.objectContaining({kind:'reference', reference:ref}))
    doc.lesson.scene.landmarks[0].label = 'Старая пристань'
    doc.lesson.scene.actors.find(a => a.id === 'raft')!.name = 'Первый плот'
    const factValue = doc.lesson.parameters.find(p => p.id === 'path')!
    factValue.value = '8500'
    factValue.unit = 'm'
    expect(resolveStatement(doc).text).toContain('к отметке «Старая пристань» путь участника «Первый плот» составил 8500 м.')
    factValue.given = false
    expect(resolveStatementReference(doc.lesson, ref)).toMatchObject({status:'unknown'})
    expect(resolveStatement(doc).text).not.toContain('8500')
    delete doc.lesson.eventFacts
    expect(resolveStatementReference(doc.lesson, ref)).toMatchObject({status:'missing'})
  })
})
