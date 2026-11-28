import { describe, expect, it } from 'vitest'
import { catalog } from '../content/catalog'
import { quantityCardLabel } from './authoringNavigation'

function inverseWork() {
  const lesson = structuredClone(catalog.find(l => l.id === 'inverse-shared-order')!)
  const duration = lesson.parameters.find(p => p.role === 'duration')!
  return {lesson, duration}
}

describe('a symbolic solo duration in the quantity cards', () => {
  it('follows a renamed worker after reordering and ignores the trial value', () => {
    const {lesson, duration} = inverseWork()
    lesson.scene.actors.reverse()
    lesson.scene.actors[1].name = 'Мария'
    duration.value = '99'
    expect(quantityCardLabel(lesson, duration)).toBe('t — Мария · время на весь заказ')
  })

  it('requires the same order, even when another numerator has the same value', () => {
    const {lesson, duration} = inverseWork()
    lesson.parameters.push({id:'other', label:'Другой заказ', value:'1', unit:'job', given:true})
    lesson.scene.actors[0].stages[0].rate = {op:'div', left:{param:'other'}, right:{param:duration.id}}
    expect(quantityCardLabel(lesson, duration)).toBe('t — длительность')
  })

  it('keeps a general duration for multiple stages, an ambiguous worker, or a changed denominator', () => {
    const {lesson, duration} = inverseWork()
    const [first, second] = lesson.scene.actors
    first.stages.push({...first.stages[0], id:'later', rate:'0'})
    expect(quantityCardLabel(lesson, duration)).toBe('t — длительность')
    first.stages.pop()
    const rate = first.stages[0].rate
    first.stages[0].rate = second.stages[0].rate
    expect(quantityCardLabel(lesson, duration)).toBe('t — длительность')
    first.stages[0].rate = second.stages[0].rate = rate
    expect(quantityCardLabel(lesson, duration)).toBe('t — длительность')
  })
})
