import { describe, expect, it } from 'vitest'
import type { Lesson, Observation } from '../domain/model'
import { solve } from '../solver/solve'

function reading(minutes: string, value: string, kind: 'position' | 'distance' = 'position'): Observation {
  return { id: kind + '-' + minutes + '-' + value, quantity: { kind, actorId: 'boat' }, minutes, value }
}

function lake(): Lesson {
  return {
    id: 'boat', title: 'Boat measurements',
    scene: { environment: 'lake', unit: 'km', period: 'hour', extent: '20', duration: '60', landmarks: [],
      actors: [{ id: 'boat', name: 'Лодка', glyph: 'boat', color: '#126', initial: { param: 'x' },
        stages: [{ id: 'depart', start: { kind: 'time', minutes: '0' }, rate: { param: 'v' } }] }] },
    parameters: [
      { id: 'x', label: 'x₀', unit: 'km', value: '6', given: false },
      { id: 'v', label: 'v', unit: 'km/h', value: '2', given: false },
    ],
    question: { kind: 'position', actorId: 'boat', minutes: '50' },
    observations: [reading('10', '3'), reading('30', '7')],
  }
}

describe('using exact observations as givens', () => {
  it('finds the speed and starting coordinate, ignores illustration and explains the graph slope', () => {
    const lesson = lake()
    lesson.question = { kind: 'position', actorId: 'boat', minutes: '55' }
    lesson.parameters.forEach(p => Object.defineProperty(p, 'value', {
      get() { throw new Error('A sample value escaped the givens boundary') },
    }))
    const result = solve(lesson)
    expect(result).toMatchObject({status: 'solved', answer: '12 км'})
    expect(result.steps.map(step => step.body).join(' ')).toContain('v = 12')
    expect(result.steps.find(step => step.title.includes('графику'))?.body).toContain('0,2 км/мин')
  })

  it('reuses the signed change in position over two equal intervals', () => {
    const lesson = lake()
    lesson.observations = [reading('10', '7'), reading('30', '3')]
    const result = solve(lesson)
    expect(result).toMatchObject({status: 'solved', answerKey: '-1'})
    expect(result.steps[1].body).toContain('50 − 30 = 20 мин')
    expect(result.steps[1].body).toContain('3 − 4 = -1 км')
  })

  it('retains free variables when one observation leaves infinitely many valid lines', () => {
    const lesson = lake()
    lesson.observations!.pop()
    expect(solve(lesson).status).toBe('underdetermined')
    lesson.question = { kind: 'position', actorId: 'boat', minutes: '10' }
    expect(solve(lesson)).toMatchObject({status: 'solved', answer: '3 км'})
  })

  it('compares contradictory rows at equal rational times and incompatible rows at other times', () => {
    const lesson = lake()
    lesson.observations!.push(reading('50', '12'))
    expect(solve(lesson).status).toBe('inconsistent')
    lesson.observations = [reading('10', '3'), reading('20/2', '4')]
    expect(solve(lesson).status).toBe('inconsistent')
  })

  it('converts speed expressed in metres per minute and initial position in metres', () => {
    const lesson = lake()
    lesson.question = { kind: 'position', actorId: 'boat', minutes: '55' }
    lesson.parameters[1].unit = 'm/min'
    lesson.parameters[0].unit = 'm'
    const result = solve(lesson)
    expect(result).toMatchObject({status: 'solved', answer: '12 км'})
    expect(result.steps.map(step => step.body).join(' ')).toContain('v = 200')
  })

  it('rechecks a distance reading after coordinate equations determine a signed speed', () => {
    const lesson = lake()
    lesson.observations = [reading('30', '6', 'distance'), reading('10', '7'), reading('30', '3')]
    expect(solve(lesson)).toMatchObject({status: 'solved', answer: '-1 км'})
    lesson.observations[0].value = '7'
    expect(solve(lesson).status).toBe('inconsistent')
  })

  it('reports the boundary of the method when distance alone cannot determine a signed rate', () => {
    const lesson = lake()
    lesson.scene.actors[0].initial = '0'
    lesson.parameters.shift()
    lesson.observations = [reading('60', '2/3', 'distance')]
    expect(['underdetermined', 'unsupported']).toContain(solve(lesson).status)
  })

  it('does not assume one line between readings on different stages', () => {
    const lesson = lake()
    lesson.scene.actors[0].stages.push({ id: 'turn', start: { kind: 'time', minutes: '20' }, rate: { param: 'w' } })
    lesson.parameters.push({ id: 'w', label: 'w', unit: 'km/h', value: '1', given: false })
    expect(solve(lesson).status).toBe('underdetermined')
  })

  it('uses shared stock at each reading, including a tank reaching capacity before reversing', () => {
    const lesson = lake()
    lesson.scene = { ...lesson.scene, environment: 'tank', unit: 'L', period: 'minute', extent: '20', initialStock: '12',
      actors: [{ ...lesson.scene.actors[0], glyph: 'inlet', initial: '0', stages: [
        { id: 'fill', start: { kind: 'time', minutes: '0' }, rate: '4' },
        { id: 'empty', start: { kind: 'time', minutes: '5' }, rate: '-2' },
      ] }] }
    lesson.parameters = []
    lesson.question = { kind: 'stockTarget', target: '4' }
    lesson.observations = [{ id: 'stock', quantity: { kind: 'stock' }, minutes: '7', value: '16' }]
    expect(solve(lesson)).toMatchObject({status: 'solved', answer: '13 мин от начала'})
    lesson.observations[0].value = '28'
    expect(solve(lesson).status).toBe('inconsistent')
  })

  it('uses a work observation as an equation in an undisclosed production rate', () => {
    const lesson = lake()
    lesson.scene = { ...lesson.scene, environment: 'work', unit: 'item', period: 'minute', initialStock: '10',
      actors: [{ ...lesson.scene.actors[0], glyph: 'worker', initial: '0' }] }
    lesson.parameters = [{ id: 'v', label: 'v', unit: 'item/min', value: '1', given: false }]
    lesson.observations = [{ id: 'stock', quantity: { kind: 'stock' }, minutes: '2', value: '15' }]
    lesson.question = { kind: 'stockTarget', target: '20' }
    expect(solve(lesson)).toMatchObject({status: 'solved', answer: '4 мин от начала'})
  })
})
