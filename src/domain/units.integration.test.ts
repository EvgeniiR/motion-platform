import { expect, it } from 'vitest'
import { withAppLocale } from '../i18n/locale'
import { solve } from '../solver/solve'
import type { Lesson } from './model'
import { compileScene } from './simulation'
import { describeDomainError } from './errors'
import { validateLesson } from './validation'

function mixedUnits(): Lesson {
  return {
    id: 'mixed', title: 'Движение по прямой',
    parameters: [
      {id: 'v', label: 'Скорость', value: '2', unit: 'м/с', given: true},
      {id: 't', label: 'Момент', value: '1', unit: 'ч', given: true},
    ],
    scene: {
      environment: 'road', unit: 'km', period: 'hour', extent: '40', duration: '60', landmarks: [],
      actors: [{id: 'a', name: 'Бегун', color: '#136', glyph: 'runner', initial: '0',
        stages: [{id: 'start', start: {kind: 'time', minutes: '0'}, rate: {param: 'v'}}]}],
    },
    question: {kind: 'position', actorId: 'a', minutes: {param: 't'}},
  }
}

it('keeps the authored data and uses one exact conversion for scene and school answer', () => {
  const lesson = mixedUnits()
  const authored = JSON.stringify(lesson)
  const frame = compileScene(lesson).stateAt(60).actors[0]
  expect(frame.rate.toString()).toBe('36/5')
  expect(frame.position.toString()).toBe('36/5')
  expect(solve(lesson)).toMatchObject({status: 'solved', answer: '7,2 км'})
  expect(JSON.stringify(lesson)).toBe(authored)
})

it('uses the same units for physical bounds and arithmetic terms as for the actor rate', () => {
  const lesson = mixedUnits()
  lesson.scene.actors[0].stages[0].rate = {op: 'add', left: {param: 'v'}, right: '21'}
  lesson.scene.actors[0].stages[0].start = {kind: 'time', minutes: {op: 'div', left: {param: 't'}, right: '2'}}
  const scene = compileScene(lesson)
  expect(scene.events[0].time.toString()).toBe('30')
  expect(scene.stateAt(60).actors[0].position.toString()).toBe('141/10')
  expect(solve(lesson)).toMatchObject({status: 'solved', answer: '14,1 км'})
})

it('keeps an undisclosed speed unknown when its units require a conversion', () => {
  const lesson = mixedUnits()
  lesson.parameters[0].given = false
  const solution = solve(lesson)
  expect(solution.status).toBe('underdetermined')
  lesson.parameters[0].value = '12345'
  expect(solve(lesson)).toEqual(solution)
  expect(compileScene(lesson).stateAt(60).actors[0].rate.toString()).toBe('44442')
})

it('reports the incompatible units in the editor and in a solver result', () => {
  const lesson = mixedUnits()
  lesson.parameters[0].unit = 'л'
  let diagnostic: unknown
  try { validateLesson(lesson) } catch (error) { diagnostic = error }
  expect(diagnostic).toMatchObject({code: 'unit', field: 'start.rate'})
  expect(describeDomainError(diagnostic)).toMatch(/л.*км\/ч/)
  withAppLocale('en', () => {
    expect(describeDomainError(diagnostic)).toBe('Incompatible units: v · L → km/h')
  })
  expect(solve(lesson).status).toBe('inconsistent')
})
