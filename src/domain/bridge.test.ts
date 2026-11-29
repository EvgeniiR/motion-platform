import { describe, expect, it } from 'vitest'
import type { Landmark, Lesson } from './model'
import { validateLesson } from './validation'

function scene(landmarks: Landmark[]): Lesson {
  return {
    id: 'rail', title: 'Rail', parameters: [{id: 'end', label: 'B', unit: 'm', value: '1250', given: true}],
    scene: {environment: 'rail', duration: '2', extent: '5', unit: 'km', period: 'hour', actors: [], landmarks},
    question: {kind: 'custom', text: ''},
  }
}
const start: Landmark = {id: 'west', label: 'A', at: '1', role: 'bridgeStart'}
const end: Landmark = {id: 'east', label: 'B', at: {param: 'end'}, role: 'bridgeEnd'}

describe('authored bridge boundaries', () => {
  it('accepts a standalone entrance and compares paired bridge endpoints in common scene coordinates', () => {
    validateLesson(scene([]))
    validateLesson(scene([start]))
    validateLesson(scene([end, start]))
    expect(() => validateLesson(scene([{...start, at:'5/4'}, end]))).toThrow(/bridge/)
    expect(() => validateLesson(scene([{...start, at:'2'}, end]))).toThrow(/bridge/)
  })
  it('rejects a far end without an entrance, repeated roles and non-rail bridge roles', () => {
    expect(() => validateLesson(scene([end]))).toThrow(/bridge/)
    expect(() => validateLesson(scene([start, {...start, id:'other'}, end]))).toThrow(/bridge/)
    const road = scene([start, end])
    road.scene.environment = 'road'
    expect(() => validateLesson(road)).toThrow(/west.role/)
  })
})
