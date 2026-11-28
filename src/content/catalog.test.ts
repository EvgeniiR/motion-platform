import { describe, expect, it } from 'vitest'
import { compileScene } from '../domain/simulation'
import { solve } from '../solver/solve'
import { catalog, generateStatement } from './catalog'

function lesson(id: string) {
  return structuredClone(catalog.find(entry => entry.id === id)!)
}

describe('the classroom problem book', () => {
  it.each([
    ['cyclist-pursuit', '90 мин от начала, на отметке 18 км'],
    ['tank-valves', '7,5 мин от начала'],
    ['shared-order', '336 мин от начала'],
    ['river-turn', '4 км'],
    ['lake-crossing', '11 км'],
    ['track-lap', '20 мин от начала'],
    ['clock-hands', '180/11 мин от начала'],
    ['train-bridge', '600 м'],
    ['inverse-shared-order', '10 ч'],
  ])('has a valid scene and the authored answer for %s', (id, answer) => {
    const task = lesson(id)
    expect(() => compileScene(task)).not.toThrow()
    expect(solve(task)).toMatchObject({ status: 'solved', answer })
  })

  it('follows edited landmark, rate, name, and delayed-start event data', () => {
    const task = lesson('cyclist-pursuit')
    expect(generateStatement(task)).toContain('от старта первого велосипедиста')
    expect(generateStatement(task)).toContain('после своего выезда')
    task.scene.landmarks[1].label = 'Поворот'
    task.parameters.find(entry => entry.id === 'marker-m')!.value = '9'
    task.parameters.find(entry => entry.id === 'second-speed')!.value = '21'
    task.scene.actors[0].name = 'Лена'
    const statement = generateStatement(task)
    expect(statement).toContain('Координата отметки «Поворот» — 9 км')
    expect(statement).toContain('«Лена» достигнет отметки «Поворот»')
    expect(statement).toContain('21 км/ч')
    expect(statement).toContain('впервые встретятся после начала этапа')
    const event = compileScene(task).events.find(entry => entry.stageId === 'second-departure')
    expect(event?.time.toString()).toBe('45')
  })

  it('leaves the animated sample invisible in both a direct fact and an arithmetic expression', () => {
    const task = lesson('track-lap')
    const original = generateStatement(task)
    expect(original).toContain('(v + 21) км/ч')
    expect(original).not.toContain('42')
    task.parameters.find(entry => entry.id === 'pace')!.value = '77'
    expect(generateStatement(task)).toBe(original)
    expect(solve(task).answer).toBe('20 мин от начала')
  })

  it('states observations as givens while leaving hidden samples untouched by edits', () => {
    const task = lesson('lake-crossing')
    expect(generateStatement(task)).toContain('Через 30 мин от начала координата участника «Лодка» — 7 км')
    task.observations![1].value = '8'
    const statement = generateStatement(task)
    expect(statement).toContain('Через 30 мин от начала координата участника «Лодка» — 8 км')
    expect(statement).toContain('x₀ км')
    expect(statement).toContain('v км/ч')
    expect(statement).not.toContain('12')
    expect(solve(task).answer).toBe('13 км')
  })

  it('keeps an authored mixed unit aligned with its numeral and names the train endpoint', () => {
    const statement = generateStatement(lesson('train-bridge'))
    expect(statement).toContain('36 км/ч')
    expect(statement).toContain('Длина поезда — 180 м')
    expect(statement).toContain('координата переднего конца поезда через 1 мин')
    expect(statement).not.toContain('600')
  })

  it('regenerates signed directions and the strict lower bound for head-on motion', () => {
    const task = lesson('cyclist-pursuit')
    task.scene.actors[1].initial = '25'
    task.scene.actors[1].stages[0].start = { kind: 'time', minutes: '0' }
    task.scene.actors[1].stages[0].rate = '-18'
    task.question = { kind: 'firstCoincidence', firstId: 'first', secondId: 'second', afterMinutes: '2' }
    const statement = generateStatement(task)
    expect(statement).toContain('в сторону уменьшения координаты со скоростью 18 км/ч')
    expect(statement).toContain('впервые встретятся после момента 2 мин')
  })

  it('renders the inverse lesson’s premises while a changed sample leaves its answer intact', () => {
    const task = lesson('inverse-shared-order')
    const statement = generateStatement(task)
    expect(statement).toContain('t > 0 ч')
    expect(statement).toContain('t + 5')
    expect(statement).toContain('· 6')
    expect(statement).toContain('Найдите время t (ч).')
    expect(statement).not.toContain('10 ч')
    task.parameters.find(entry => entry.id === 'solo-time')!.value = '12'
    expect(generateStatement(task)).toBe(statement)
    expect(solve(task).answer).toBe('10 ч')
    task.parameters.find(entry => entry.id === 'extra-time')!.value = '0'
    expect(generateStatement(task)).toContain('t + 0')
    expect(solve(task).answer).toBe('12 ч')
  })

  it('retains the physical duration bound after the explicit bound is removed', () => {
    const task = lesson('inverse-shared-order')
    const duration = task.parameters.find(entry => entry.id === 'solo-time')!
    delete duration.domain
    const statement = generateStatement(task)
    expect(statement).toContain('t ≥ 0 ч')
    expect(statement).toContain('Найдите время t (ч).')
    duration.value = '-3'
    expect(generateStatement(task)).toBe(statement)
    expect(solve(task)).toMatchObject({ status: 'solved', answer: '10 ч' })
  })

  it('states standard clock readings from known hands only', () => {
    const task = lesson('clock-hands')
    expect(generateStatement(task)).toContain('часы показывают 3:00')
    expect(generateStatement(task)).toContain('часовая и минутная стрелки впервые совпадут')
    task.parameters.push({ id: 'hidden-angle', label: 'α', value: '90', unit: 'deg', given: false })
    task.scene.actors[0].initial = { param: 'hidden-angle' }
    const statement = generateStatement(task)
    expect(statement).not.toContain('3:00')
    expect(statement).not.toContain('90°')
    expect(statement).toContain('α°')
  })

  it('preserves a custom question verbatim, including multiple lines', () => {
    const task = lesson('lake-crossing')
    const text = 'Почему расстояния различаются?\n\nЗапишите свой ответ. '
    task.question = { kind: 'custom', text }
    expect(generateStatement(task).endsWith(text)).toBe(true)
  })
})
